import { authorizeAccountBusiness } from "./account-security.js";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer"
};
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_CLONES = 30;
const MAX_SOURCES = 20;
const MAX_SOURCE_CHARS = 30000;

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function cleanText(value, max, { required = false } = {}) {
  if (typeof value !== "string") return required ? null : "";
  const result = value.trim();
  if ((required && !result) || result.length > max) return null;
  return result;
}

function validateClone(body, { requireName = true } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const name = cleanText(body.name, 80, { required: requireName });
  const websiteName = cleanText(body.websiteName ?? "", 120);
  const websiteUrl = cleanText(body.websiteUrl ?? "", 300);
  if (name === null || websiteName === null || websiteUrl === null) return null;
  if (websiteUrl) {
    try {
      const url = new URL(websiteUrl);
      if (url.protocol !== "https:" || url.username || url.password) return null;
    } catch { return null; }
  }
  const rawSources = body.knowledgeSources ?? [];
  if (!Array.isArray(rawSources) || rawSources.length > MAX_SOURCES) return null;
  const sources = [];
  for (const item of rawSources) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const sourceType = item.sourceType;
    if (!["manual", "text", "markdown"].includes(sourceType)) return null;
    const title = cleanText(item.title ?? "", 160);
    const sourceContent = typeof item.content === "string" ? item.content : null;
    if (title === null || sourceContent === null || sourceContent.length > MAX_SOURCE_CHARS) return null;
    sources.push({ sourceType, title, content: sourceContent });
  }
  return { name, websiteName, websiteUrl, sources };
}

function changes(result) {
  return result?.meta?.changes ?? result?.changes ?? 0;
}

async function readBoundedBody(request, maxBytes) {
  const declaredLength = request.headers.get("Content-Length");
  if (declaredLength && /^[0-9]+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    return { tooLarge: true };
  }
  if (!request.body) return { text: "" };
  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel("Request body exceeds the configured limit.");
        return { tooLarge: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { invalidEncoding: true };
  }
}

export async function handleAiStudioRequest(request, db, businessId, cloneId = null) {
  const method = request.method;
  if (!["GET", "POST", "PUT", "DELETE"].includes(method)) {
    return reply({ error: "Method not allowed." }, 405);
  }
  if (!db || typeof db.prepare !== "function" || typeof db.batch !== "function") {
    return reply({ error: "AI Studio cloud service is not available." }, 503);
  }

  try {
    const membership = await authorizeAccountBusiness(
      request, db, businessId,
      method === "GET" ? ["owner", "admin", "staff"] : ["owner", "admin"]
    );
    if (!membership) return reply({ error: "Business access denied." }, 403);

    // A valid membership does not grant access while its business is inactive.
    const activeBusiness = await db.prepare(
      "SELECT id FROM businesses WHERE id = ? AND status = 'active'"
    ).bind(businessId).first();
    if (!activeBusiness) return reply({ error: "Business not found or inactive." }, 404);

    if (method !== "GET") {
      const origin = request.headers.get("Origin");
      let sameOrigin = false;
      try {
        const target = new URL(request.url);
        sameOrigin = typeof origin === "string" && new URL(origin).origin === origin &&
          new URL(origin).origin === target.origin;
      } catch { sameOrigin = false; }
      if (!sameOrigin) return reply({ error: "Request origin is not allowed." }, 403);
      if ((request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
        return reply({ error: "Unsupported content type." }, 415);
      }
    }

    if (!cloneId && method === "GET") {
      const result = await db.prepare(
        "SELECT id, name, website_name AS websiteName, website_url AS websiteUrl, status, created_at AS createdAt, updated_at AS updatedAt " +
        "FROM ai_clones WHERE business_id = ? ORDER BY updated_at DESC LIMIT 30"
      ).bind(businessId).all();
      return reply({ assistants: Array.isArray(result?.results) ? result.results : [] });
    }

    if (!cloneId && method === "POST") {
      const bounded = await readBoundedBody(request, MAX_BODY_BYTES);
    if (bounded.tooLarge) return reply({ error: "AI assistant data is too large." }, 413);
    if (bounded.invalidEncoding) return reply({ error: "Invalid JSON encoding." }, 400);
    let body;
    try { body = JSON.parse(bounded.text); } catch { return reply({ error: "Invalid JSON." }, 400); }
      const data = validateClone(body);
      if (!data) return reply({ error: "One or more assistant fields are invalid." }, 400);
      const count = await db.prepare("SELECT COUNT(*) AS total FROM ai_clones WHERE business_id = ?")
        .bind(businessId).first();
      if (!Number.isSafeInteger(count?.total) || count.total >= MAX_CLONES) {
        return reply({ error: "This business has reached the 30-assistant limit." }, 409);
      }
      const cloneIdNew = crypto.randomUUID();
      const now = Date.now();
      // Enforce the per-business limit inside the INSERT itself. The earlier
      // count is a fast rejection only; concurrent creates must not exceed MAX_CLONES.
      const statements = [db.prepare(
        "INSERT INTO ai_clones (id, business_id, created_by_user_id, name, website_name, website_url, status, created_at, updated_at) " +
        "SELECT ?, ?, ?, ?, ?, ?, 'draft', ?, ? WHERE EXISTS (" +
        "SELECT 1 FROM businesses WHERE id = ? AND status = 'active') " +
        "AND (SELECT COUNT(*) FROM ai_clones WHERE business_id = ?) < ?"
      ).bind(cloneIdNew, businessId, membership.userId, data.name, data.websiteName, data.websiteUrl, now, now,
        businessId, businessId, MAX_CLONES)];
      for (const source of data.sources) {
        statements.push(db.prepare(
          "INSERT INTO ai_knowledge_sources (id, business_id, clone_id, source_type, title, content, created_at, updated_at) " +
          "SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (" +
          "SELECT 1 FROM ai_clones WHERE id = ? AND business_id = ?)"
        ).bind(crypto.randomUUID(), businessId, cloneIdNew, source.sourceType, source.title, source.content, now, now,
          cloneIdNew, businessId));
      }
      const results = await db.batch(statements);
      const created = results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0;
      if (created !== 1) {
        return reply({ error: "The business is unavailable or has reached the 30-assistant limit." }, 409);
      }
      return reply({ success: true, assistantId: cloneIdNew, status: "draft" }, 201);
    }

    if (!cloneId) return reply({ error: "Not found." }, 404);
    if (cloneId.length > 80) return reply({ error: "Not found." }, 404);

    if (method === "GET") {
      const assistant = await db.prepare(
        "SELECT id, name, website_name AS websiteName, website_url AS websiteUrl, status, created_at AS createdAt, updated_at AS updatedAt " +
        "FROM ai_clones WHERE business_id = ? AND id = ?"
      ).bind(businessId, cloneId).first();
      if (!assistant) return reply({ error: "Assistant not found." }, 404);
      const sources = await db.prepare(
        "SELECT id, source_type AS sourceType, title, content, created_at AS createdAt, updated_at AS updatedAt " +
        "FROM ai_knowledge_sources WHERE business_id = ? AND clone_id = ? ORDER BY created_at ASC"
      ).bind(businessId, cloneId).all();
      return reply({ assistant, knowledgeSources: Array.isArray(sources?.results) ? sources.results : [] });
    }

    if (method === "DELETE") {
      const assistant = await db.prepare(
        "SELECT id, status FROM ai_clones WHERE business_id = ? AND id = ?"
      ).bind(businessId, cloneId).first();
      if (!assistant) return reply({ error: "Assistant not found." }, 404);
      if (assistant.status !== "draft") {
        return reply({ error: "Only draft assistants can be deleted until the publish lifecycle is available." }, 409);
      }
      const savedVersion = await db.prepare(
        "SELECT id FROM ai_clone_versions WHERE business_id = ? AND clone_id = ? LIMIT 1"
      ).bind(businessId, cloneId).first();
      if (savedVersion) {
        return reply({ error: "This assistant has immutable saved versions and cannot be deleted." }, 409);
      }
      const result = await db.prepare("DELETE FROM ai_clones WHERE business_id = ? AND id = ? AND status = 'draft'")
        .bind(businessId, cloneId).run();
      if (changes(result) !== 1) return reply({ error: "Assistant not found or no longer editable." }, 409);
      return reply({ success: true });
    }

    const assistant = await db.prepare(
      "SELECT id, status FROM ai_clones WHERE business_id = ? AND id = ?"
    ).bind(businessId, cloneId).first();
    if (!assistant) return reply({ error: "Assistant not found." }, 404);
    if (assistant.status !== "draft") {
      return reply({ error: "Only draft assistants can be edited until the publish lifecycle is available." }, 409);
    }

    const bounded = await readBoundedBody(request, MAX_BODY_BYTES);
    if (bounded.tooLarge) return reply({ error: "AI assistant data is too large." }, 413);
    if (bounded.invalidEncoding) return reply({ error: "Invalid JSON encoding." }, 400);
    let body;
    try { body = JSON.parse(bounded.text); } catch { return reply({ error: "Invalid JSON." }, 400); }
    const data = validateClone(body);
    if (!data) return reply({ error: "One or more assistant fields are invalid." }, 400);
    const now = Date.now();
    const statements = [
      db.prepare(
        "UPDATE ai_clones SET name = ?, website_name = ?, website_url = ?, updated_at = ? WHERE business_id = ? AND id = ?"
      ).bind(data.name, data.websiteName, data.websiteUrl, now, businessId, cloneId),
      db.prepare("DELETE FROM ai_knowledge_sources WHERE business_id = ? AND clone_id = ?")
        .bind(businessId, cloneId)
    ];
    for (const source of data.sources) {
      statements.push(db.prepare(
        "INSERT INTO ai_knowledge_sources (id, business_id, clone_id, source_type, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(crypto.randomUUID(), businessId, cloneId, source.sourceType, source.title, source.content, now, now));
    }
    const result = await db.batch(statements);
    if (changes(result?.[0]) !== 1) return reply({ error: "Assistant not found." }, 404);
    return reply({ success: true, assistantId: cloneId, status: "draft" });
  } catch (error) {
    console.error("AI Studio cloud request failed:", error?.message || "DatabaseError");
    return reply({ error: "AI Studio cloud service is temporarily unavailable." }, 503);
  }
}


// Read-only structural pre-publish check. This does not call an AI model,
// change assistant status, or make the assistant available to customers.
export async function handleAiStudioValidationRequest(request, db, businessId, cloneId) {
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  if (!db || typeof db.prepare !== "function") return reply({ error: "AI Studio validation service is not available." }, 503);
  if (!businessId || !cloneId || businessId.length > 128 || cloneId.length > 80) {
    return reply({ error: "Assistant not found." }, 404);
  }
  try {
    const membership = await authorizeAccountBusiness(request, db, businessId, ["owner", "admin", "staff"]);
    if (!membership) return reply({ error: "Business access denied." }, 403);
    const activeBusiness = await db.prepare(
      "SELECT id FROM businesses WHERE id = ? AND status = 'active'"
    ).bind(businessId).first();
    if (!activeBusiness) return reply({ error: "Business not found or inactive." }, 404);

    const origin = request.headers.get("Origin");
    let sameOrigin = false;
    try {
      const target = new URL(request.url);
      sameOrigin = typeof origin === "string" && new URL(origin).origin === origin &&
        new URL(origin).origin === target.origin;
    } catch { sameOrigin = false; }
    if (!sameOrigin) return reply({ error: "Request origin is not allowed." }, 403);
    if ((request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
      return reply({ error: "Unsupported content type." }, 415);
    }
    const bounded = await readBoundedBody(request, 8 * 1024);
    if (bounded.tooLarge) return reply({ error: "Validation request is too large." }, 413);
    if (bounded.invalidEncoding) return reply({ error: "Invalid JSON encoding." }, 400);
    let body;
    try { body = JSON.parse(bounded.text); } catch { return reply({ error: "Invalid JSON." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 0) {
      return reply({ error: "Validation request must be an empty JSON object." }, 400);
    }

    const assistant = await db.prepare(
      "SELECT id, name, status FROM ai_clones WHERE business_id = ? AND id = ?"
    ).bind(businessId, cloneId).first();
    if (!assistant) return reply({ error: "Assistant not found." }, 404);
    if (assistant.status !== "draft") return reply({ error: "Only draft assistants can be validated before publishing." }, 409);
    const sourceResult = await db.prepare(
      "SELECT source_type AS sourceType, title, content FROM ai_knowledge_sources WHERE business_id = ? AND clone_id = ? ORDER BY created_at ASC LIMIT 21"
    ).bind(businessId, cloneId).all();
    const sources = Array.isArray(sourceResult?.results) ? sourceResult.results : [];
    const populatedSources = sources.filter(source => typeof source.content === "string" && source.content.trim().length > 0);
    const totalCharacters = populatedSources.reduce((total, source) => total + source.content.length, 0);
    const checks = [
      { id: "assistant_name", passed: typeof assistant.name === "string" && assistant.name.trim().length > 0 },
      { id: "knowledge_source", passed: populatedSources.length > 0 },
      { id: "source_limit", passed: sources.length <= MAX_SOURCES },
      { id: "content_limit", passed: sources.every(source => typeof source.content === "string" && source.content.length <= MAX_SOURCE_CHARS) }
    ];
    const valid = checks.every(check => check.passed);
    return reply({
      assistantId: assistant.id, valid, status: valid ? "ready_for_review" : "needs_work",
      publishable: false, evaluation: "structural_only", sourceCount: sources.length,
      populatedSourceCount: populatedSources.length, totalKnowledgeCharacters: totalCharacters, checks,
      notice: "This is a structural pre-publish check only. AI answer quality, website ingestion, live delivery, and customer access have not been tested."
    });
  } catch (error) {
    console.error("AI Studio validation failed:", error?.message || "DatabaseError");
    return reply({ error: "AI Studio validation service is temporarily unavailable." }, 503);
  }
}

// Immutable, tenant-scoped configuration snapshots. Creating a version never
// changes assistant status and never makes an assistant customer-accessible.
export async function handleAiStudioVersionsRequest(request, db, businessId, cloneId) {
  if (!["GET", "POST"].includes(request.method)) return reply({ error: "Method not allowed." }, 405);
  if (!db || typeof db.prepare !== "function") return reply({ error: "AI Studio version service is not available." }, 503);
  if (!businessId || !cloneId || businessId.length > 128 || cloneId.length > 80) {
    return reply({ error: "Assistant not found." }, 404);
  }

  try {
    const membership = await authorizeAccountBusiness(
      request, db, businessId, request.method === "GET" ? ["owner", "admin", "staff"] : ["owner", "admin"]
    );
    if (!membership) return reply({ error: "Business access denied." }, 403);
    const activeBusiness = await db.prepare(
      "SELECT id FROM businesses WHERE id = ? AND status = 'active'"
    ).bind(businessId).first();
    if (!activeBusiness) return reply({ error: "Business not found or inactive." }, 404);

    if (request.method === "POST") {
      const origin = request.headers.get("Origin");
      let sameOrigin = false;
      try {
        const target = new URL(request.url);
        sameOrigin = typeof origin === "string" && new URL(origin).origin === origin &&
          new URL(origin).origin === target.origin;
      } catch { sameOrigin = false; }
      if (!sameOrigin) return reply({ error: "Request origin is not allowed." }, 403);
      if ((request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
        return reply({ error: "Unsupported content type." }, 415);
      }
      const bounded = await readBoundedBody(request, 8 * 1024);
      if (bounded.tooLarge) return reply({ error: "Version request is too large." }, 413);
      if (bounded.invalidEncoding) return reply({ error: "Invalid JSON encoding." }, 400);
      let body;
      try { body = JSON.parse(bounded.text); } catch { return reply({ error: "Invalid JSON." }, 400); }
      if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 0) {
        return reply({ error: "Version request must be an empty JSON object." }, 400);
      }
    }

    const assistant = await db.prepare(
      "SELECT id, name, website_name AS websiteName, website_url AS websiteUrl, status " +
      "FROM ai_clones WHERE business_id = ? AND id = ?"
    ).bind(businessId, cloneId).first();
    if (!assistant) return reply({ error: "Assistant not found." }, 404);

    if (request.method === "GET") {
      const result = await db.prepare(
        "SELECT id, version_number AS versionNumber, created_by_user_id AS createdByUserId, created_at AS createdAt " +
        "FROM ai_clone_versions WHERE business_id = ? AND clone_id = ? ORDER BY version_number DESC LIMIT 100"
      ).bind(businessId, cloneId).all();
      return reply({ assistantId: cloneId, versions: Array.isArray(result?.results) ? result.results : [] });
    }

    if (assistant.status !== "draft") {
      return reply({ error: "Only draft assistants can create configuration snapshots." }, 409);
    }
    const sourcesResult = await db.prepare(
      "SELECT source_type AS sourceType, title, content FROM ai_knowledge_sources " +
      "WHERE business_id = ? AND clone_id = ? ORDER BY created_at ASC"
    ).bind(businessId, cloneId).all();
    const sources = Array.isArray(sourcesResult?.results) ? sourcesResult.results : [];
    if (sources.length > MAX_SOURCES || sources.some(source =>
      typeof source.content !== "string" || source.content.length > MAX_SOURCE_CHARS
    )) {
      return reply({ error: "Assistant configuration exceeds the supported version snapshot limits." }, 409);
    }

    const latest = await db.prepare(
      "SELECT COALESCE(MAX(version_number), 0) AS latestVersion " +
      "FROM ai_clone_versions WHERE business_id = ? AND clone_id = ?"
    ).bind(businessId, cloneId).first();
    if (!Number.isSafeInteger(latest?.latestVersion) || latest.latestVersion < 0) {
      return reply({ error: "Version history is unavailable." }, 503);
    }
    if (latest.latestVersion >= 100) return reply({ error: "This assistant has reached the 100-version history limit." }, 409);

    const versionNumber = latest.latestVersion + 1;
    const versionId = crypto.randomUUID();
    const createdAt = Date.now();
    const snapshot = JSON.stringify({
      schemaVersion: 1,
      assistant: {
        name: assistant.name,
        websiteName: assistant.websiteName || "",
        websiteUrl: assistant.websiteUrl || ""
      },
      knowledgeSources: sources
    });
    const result = await db.prepare(
      "INSERT INTO ai_clone_versions " +
      "(id, business_id, clone_id, version_number, snapshot_json, created_by_user_id, created_at) " +
      "SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (" +
      "SELECT 1 FROM ai_clones WHERE business_id = ? AND id = ? AND status = 'draft') " +
      "AND NOT EXISTS (SELECT 1 FROM ai_clone_versions WHERE business_id = ? AND clone_id = ? AND version_number = ?)"
    ).bind(versionId, businessId, cloneId, versionNumber, snapshot, membership.userId, createdAt,
      businessId, cloneId, businessId, cloneId, versionNumber).run();
    if (changes(result) !== 1) {
      return reply({ error: "Assistant changed or another version was saved concurrently. Refresh and try again." }, 409);
    }
    return reply({
      success: true, assistantId: cloneId, version: {
        id: versionId, versionNumber, createdByUserId: membership.userId, createdAt
      },
      notice: "Immutable configuration snapshot saved. The assistant remains a draft and is not published."
    }, 201);
  } catch (error) {
    console.error("AI Studio version request failed:", error?.message || "DatabaseError");
    return reply({ error: "AI Studio version service is temporarily unavailable." }, 503);
  }
}

// Restore a prior snapshot into a draft only. The current draft is first
// checkpointed as a new immutable version in the same D1 batch.
export async function handleAiStudioVersionRestoreRequest(request, db, businessId, cloneId, versionId) {
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  if (!db || typeof db.prepare !== "function" || typeof db.batch !== "function") {
    return reply({ error: "AI Studio restore service is not available." }, 503);
  }
  if (!businessId || !cloneId || !versionId || businessId.length > 128 ||
      cloneId.length > 80 || versionId.length > 80) {
    return reply({ error: "Assistant version not found." }, 404);
  }

  try {
    const membership = await authorizeAccountBusiness(request, db, businessId, ["owner", "admin"]);
    if (!membership) return reply({ error: "Business access denied." }, 403);
    const activeBusiness = await db.prepare(
      "SELECT id FROM businesses WHERE id = ? AND status = 'active'"
    ).bind(businessId).first();
    if (!activeBusiness) return reply({ error: "Business not found or inactive." }, 404);

    const origin = request.headers.get("Origin");
    let sameOrigin = false;
    try {
      const target = new URL(request.url);
      sameOrigin = typeof origin === "string" && new URL(origin).origin === origin &&
        new URL(origin).origin === target.origin;
    } catch { sameOrigin = false; }
    if (!sameOrigin) return reply({ error: "Request origin is not allowed." }, 403);
    if ((request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== "application/json") {
      return reply({ error: "Unsupported content type." }, 415);
    }
    const bounded = await readBoundedBody(request, 8 * 1024);
    if (bounded.tooLarge) return reply({ error: "Restore request is too large." }, 413);
    if (bounded.invalidEncoding) return reply({ error: "Invalid JSON encoding." }, 400);
    let body;
    try { body = JSON.parse(bounded.text); } catch { return reply({ error: "Invalid JSON." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 0) {
      return reply({ error: "Restore request must be an empty JSON object." }, 400);
    }

    const assistant = await db.prepare(
      "SELECT id, name, website_name AS websiteName, website_url AS websiteUrl, status, updated_at AS updatedAt " +
      "FROM ai_clones WHERE business_id = ? AND id = ?"
    ).bind(businessId, cloneId).first();
    if (!assistant) return reply({ error: "Assistant not found." }, 404);
    if (assistant.status !== "draft") return reply({ error: "Only draft assistants can restore a saved version." }, 409);

    const saved = await db.prepare(
      "SELECT id, snapshot_json AS snapshotJson FROM ai_clone_versions " +
      "WHERE business_id = ? AND clone_id = ? AND id = ?"
    ).bind(businessId, cloneId, versionId).first();
    if (!saved) return reply({ error: "Assistant version not found." }, 404);

    let snapshot;
    try { snapshot = JSON.parse(saved.snapshotJson); } catch { return reply({ error: "Saved assistant version is invalid." }, 409); }
    if (!snapshot || snapshot.schemaVersion !== 1 || !snapshot.assistant || !Array.isArray(snapshot.knowledgeSources)) {
      return reply({ error: "Saved assistant version uses an unsupported format." }, 409);
    }
    const restored = validateClone({
      name: snapshot.assistant.name,
      websiteName: snapshot.assistant.websiteName,
      websiteUrl: snapshot.assistant.websiteUrl,
      knowledgeSources: snapshot.knowledgeSources
    });
    if (!restored) return reply({ error: "Saved assistant version failed configuration validation." }, 409);

    const currentSourcesResult = await db.prepare(
      "SELECT source_type AS sourceType, title, content FROM ai_knowledge_sources " +
      "WHERE business_id = ? AND clone_id = ? ORDER BY created_at ASC, id ASC"
    ).bind(businessId, cloneId).all();
    const currentSources = Array.isArray(currentSourcesResult?.results) ? currentSourcesResult.results : [];
    if (currentSources.length > MAX_SOURCES || currentSources.some(source =>
      typeof source.content !== "string" || source.content.length > MAX_SOURCE_CHARS
    )) return reply({ error: "Current assistant configuration exceeds version snapshot limits." }, 409);

    const latest = await db.prepare(
      "SELECT COALESCE(MAX(version_number), 0) AS latestVersion " +
      "FROM ai_clone_versions WHERE business_id = ? AND clone_id = ?"
    ).bind(businessId, cloneId).first();
    if (!Number.isSafeInteger(latest?.latestVersion) || latest.latestVersion < 0) {
      return reply({ error: "Version history is unavailable." }, 503);
    }
    if (latest.latestVersion >= 100) return reply({ error: "This assistant has reached the 100-version history limit." }, 409);

    const checkpointVersion = latest.latestVersion + 1;
    const checkpointId = crypto.randomUUID();
    const now = Math.max(Date.now(), Number(assistant.updatedAt || 0) + 1);
    const checkpoint = JSON.stringify({
      schemaVersion: 1,
      assistant: {
        name: assistant.name,
        websiteName: assistant.websiteName || "",
        websiteUrl: assistant.websiteUrl || ""
      },
      knowledgeSources: currentSources
    });
    const statements = [
      db.prepare(
        "INSERT INTO ai_clone_versions " +
        "(id, business_id, clone_id, version_number, snapshot_json, created_by_user_id, created_at) " +
        "SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (" +
        "SELECT 1 FROM ai_clones WHERE business_id = ? AND id = ? AND status = 'draft') " +
        "AND NOT EXISTS (SELECT 1 FROM ai_clone_versions WHERE business_id = ? AND clone_id = ? AND version_number = ?)"
      ).bind(checkpointId, businessId, cloneId, checkpointVersion, checkpoint, membership.userId, now,
        businessId, cloneId, businessId, cloneId, checkpointVersion),
      db.prepare(
        "UPDATE ai_clones SET name = ?, website_name = ?, website_url = ?, updated_at = ? " +
        "WHERE business_id = ? AND id = ? AND status = 'draft' AND updated_at = ? " +
        "AND EXISTS (SELECT 1 FROM ai_clone_versions WHERE id = ? AND business_id = ? AND clone_id = ?)"
      ).bind(restored.name, restored.websiteName, restored.websiteUrl, now, businessId, cloneId,
        assistant.updatedAt, checkpointId, businessId, cloneId),
      db.prepare(
        "DELETE FROM ai_knowledge_sources WHERE business_id = ? AND clone_id = ? " +
        "AND EXISTS (SELECT 1 FROM ai_clones WHERE business_id = ? AND id = ? AND status = 'draft' AND updated_at = ?)"
      ).bind(businessId, cloneId, businessId, cloneId, now)
    ];
    for (const source of restored.sources) {
      statements.push(db.prepare(
        "INSERT INTO ai_knowledge_sources (id, business_id, clone_id, source_type, title, content, created_at, updated_at) " +
        "SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (" +
        "SELECT 1 FROM ai_clones WHERE business_id = ? AND id = ? AND status = 'draft' AND updated_at = ?)"
      ).bind(crypto.randomUUID(), businessId, cloneId, source.sourceType, source.title, source.content, now, now,
        businessId, cloneId, now));
    }
    const results = await db.batch(statements);
    if (changes(results?.[0]) !== 1 || changes(results?.[1]) !== 1) {
      return reply({ error: "Assistant changed or another version was saved concurrently. Refresh and try again." }, 409);
    }
    return reply({
      success: true, assistantId: cloneId, status: "draft",
      restoredFromVersionId: saved.id,
      checkpointVersion: { id: checkpointId, versionNumber: checkpointVersion, createdAt: now },
      notice: "The selected snapshot was restored to the draft. The previous draft was preserved as a new immutable version; nothing was published."
    });
  } catch (error) {
    console.error("AI Studio version restore failed:", error?.message || "DatabaseError");
    return reply({ error: "AI Studio restore service is temporarily unavailable." }, 503);
  }
}
