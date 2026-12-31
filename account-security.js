const HASH_NAME = "SHA-256";
const PBKDF2_ITERATIONS = 310000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TOKEN_MAX_AGE_MS = 60 * 60 * 1000;

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Invalid base64url value.");
  }
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

async function derivePassword(password, salt, iterations = PBKDF2_ITERATIONS) {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
  );
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: HASH_NAME, salt, iterations
  }, material, HASH_BYTES * 8));
}

/**
 * Store the returned string in users.password_hash. Never store the password.
 * Password policy at the account endpoint must enforce 12–256 characters.
 */
export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) {
    throw new Error("Password must be between 12 and 256 characters.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derivePassword(password, salt);
  return "pbkdf2-sha256$" + PBKDF2_ITERATIONS + "$" +
    toBase64Url(salt) + "$" + toBase64Url(derived);
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256 ||
      typeof storedHash !== "string" || storedHash.length > 256) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256" ||
      !/^\d+$/.test(parts[1])) return false;
  const iterations = Number(parts[1]);
  // Accept only the current fixed work factor; never let a stored row request
  // an unbounded amount of CPU from a login request.
  if (iterations !== PBKDF2_ITERATIONS) return false;
  try {
    const salt = fromBase64Url(parts[2]);
    const expected = fromBase64Url(parts[3]);
    if (salt.length !== SALT_BYTES || expected.length !== HASH_BYTES) return false;
    const actual = await derivePassword(password, salt, iterations);
    // Compare the fixed-length derived key without an early-exit string check.
    let difference = 0;
    for (let index = 0; index < HASH_BYTES; index++) {
      difference |= actual[index] ^ expected[index];
    }
    return difference === 0;
  } catch {
    return false;
  }
}

/** Create a 256-bit opaque cookie token. Persist only hashSessionToken(token). */
export function createSessionToken() {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashSessionToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("Invalid session token.");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Build a hardened account-session cookie for a bounded positive lifetime. */
export function buildAccountSessionCookie(token, maxAgeSeconds) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("Invalid session token.");
  }
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1 || maxAgeSeconds > 604800) {
    throw new Error("Invalid session lifetime.");
  }
  return `bn_account=${token}; Max-Age=${maxAgeSeconds}; Path=/; Secure; HttpOnly; SameSite=Strict`;
}

/** Clear the account-session cookie using the same cookie scope and flags. */
export function clearAccountSessionCookie() {
  return "bn_account=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict";
}

/** Read only a well-formed opaque account token from the unique session cookie. */
export function readAccountSessionToken(cookieHeader) {
  const token = readUniqueCookie(cookieHeader, "bn_account");
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token)
    ? token
    : null;
}

/** Create a 256-bit one-time verification or recovery token. Store only its hash. */
export function createOneTimeToken() {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Hash a one-time token for storage in account_tokens.token_hash. */
export async function hashOneTimeToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("Invalid one-time token.");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Accept a one-time token record only for the expected purpose while it is
 * unconsumed and unexpired. D1 stores these timestamps as integer milliseconds.
 */
export function isOneTimeTokenRecordActive(record, expectedPurpose, now = Date.now()) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return false;
  if (!["verify_email", "password_reset"].includes(expectedPurpose) ||
      record.purpose !== expectedPurpose || record.consumed_at != null) return false;
  if (!Number.isSafeInteger(record.created_at) ||
      !Number.isSafeInteger(record.expires_at) ||
      !Number.isSafeInteger(now) ||
      record.created_at > now ||
      record.expires_at <= record.created_at) return false;
  const maximumAge = expectedPurpose === "verify_email"
    ? EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS
    : PASSWORD_RESET_TOKEN_MAX_AGE_MS;
  if (record.expires_at - record.created_at > maximumAge) return false;
  return record.expires_at > now;
}


/**
 * A session is usable only while its database record is unrevoked, unexpired,
 * and tied to an active, verified account. Pass the joined user fields from D1.
 */
export function isSessionRecordActive(record, now = Date.now()) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return false;
  if (record.revoked_at != null) return false;
  if (record.user_status !== "active" ||
      !Number.isSafeInteger(record.email_verified_at)) return false;
  if (!Number.isSafeInteger(record.created_at) ||
      !Number.isSafeInteger(record.expires_at) ||
      !Number.isSafeInteger(record.email_verified_at) ||
      !Number.isSafeInteger(now) ||
      record.created_at > now ||
      record.email_verified_at > now ||
      record.expires_at <= record.created_at ||
      record.expires_at - record.created_at > 604800000) return false;
  return record.expires_at > now;
}

/**
 * Authorize only a membership belonging to the authenticated user and exact
 * requested business. Roles must be supplied by server code, never by request data.
 */
export function membershipAllowsBusiness(membership, userId, businessId, allowedRoles) {
  if (!membership || typeof membership !== "object" || Array.isArray(membership)) return false;
  if (typeof userId !== "string" || !userId ||
      typeof businessId !== "string" || !businessId ||
      membership.user_id !== userId || membership.business_id !== businessId ||
      !Array.isArray(allowedRoles)) return false;
  return allowedRoles.includes(membership.role);
}


/** Read one exact cookie name; reject duplicates to avoid parser ambiguity. */
export function readUniqueCookie(cookieHeader, cookieName) {
  if (typeof cookieHeader !== "string" || cookieHeader.length > 8192 ||
      typeof cookieName !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(cookieName)) return null;
  let found = null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== cookieName) continue;
    if (found !== null) return null;
    const value = part.slice(separator + 1).trim();
    if (!value || /[\r\n;]/.test(value)) return null;
    found = value;
  }
  return found;
}

/** Require an exact serialized Origin matching the target URL's origin. */
export function isSameOriginRequest(targetUrl, originHeader) {
  if (typeof targetUrl !== "string" || typeof originHeader !== "string" ||
      !originHeader || originHeader === "null") return false;
  try {
    const target = new URL(targetUrl);
    const origin = new URL(originHeader);
    return origin.origin === originHeader && origin.origin === target.origin;
  } catch {
    return false;
  }
}


/**
 * Normalize a conventional ASCII email address for unique account lookup.
 * Returns the lowercase address, or null for unsupported/malformed input.
 * This intentionally rejects display-name syntax and internationalized addresses.
 */
export function normalizeAccountEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim();
  if (!email || email.length > 320 || /[^\x21-\x7E]/.test(email)) return null;
  const at = email.indexOf("@");
  if (at < 1 || at !== email.lastIndexOf("@") || at > 64) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
      !/^[A-Za-z0-9.!#$%&'*+/=?^`{|}~_-]+$/.test(local)) return null;
  if (domain.length > 253 || !domain.includes(".")) return null;
  const labels = domain.split(".");
  if (labels.some(label =>
    !label || label.length > 63 || !/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)
  )) return null;
  if (!/^[A-Za-z]{2,63}$/.test(labels[labels.length - 1])) return null;
  return email.toLowerCase();
}

/** Check account password length before invoking the expensive PBKDF2 helper. */
export function isAccountPasswordLengthValid(value) {
  return typeof value === "string" && value.length >= 12 && value.length <= 256;
}


/**
 * Resolve a browser account session against D1. Only the hashed cookie token
 * is queried; callers receive a user ID only after session and user checks.
 * Returns null for missing, malformed, expired, revoked, or unverified sessions.
 */
export async function authenticateAccountSession(request, db, now = Date.now()) {
  if (!request || typeof request.headers?.get !== "function" ||
      !db || typeof db.prepare !== "function") return null;
  const token = readAccountSessionToken(request.headers.get("Cookie") || "");
  if (!token) return null;
  const tokenHash = await hashSessionToken(token);
  const record = await db.prepare(
    "SELECT s.user_id, s.created_at, s.expires_at, s.revoked_at, " +
    "u.status AS user_status, u.email_verified_at " +
    "FROM account_sessions s JOIN users u ON u.id = s.user_id " +
    "WHERE s.token_hash = ? LIMIT 1"
  ).bind(tokenHash).first();
  if (!isSessionRecordActive(record, now)) return null;
  return { userId: record.user_id };
}


/**
 * Authenticate the account cookie and resolve an exact business membership.
 * Allowed roles are supplied by trusted server code, never by request input.
 * Returns null when the session is invalid or the user has no permitted role.
 */
export async function authorizeAccountBusiness(request, db, businessId, allowedRoles, now = Date.now()) {
  if (typeof businessId !== "string" || !businessId || businessId.length > 80 ||
      !Array.isArray(allowedRoles) || allowedRoles.length === 0 ||
      allowedRoles.some(role => !["owner", "admin", "staff"].includes(role))) return null;
  const account = await authenticateAccountSession(request, db, now);
  if (!account) return null;
  const membership = await db.prepare(
    "SELECT user_id, business_id, role FROM business_memberships " +
    "WHERE user_id = ? AND business_id = ? LIMIT 1"
  ).bind(account.userId, businessId).first();
  if (!membershipAllowsBusiness(membership, account.userId, businessId, allowedRoles)) return null;
  return { userId: account.userId, businessId, role: membership.role };
}


/**
 * Revoke the current browser account session during logout.
 * The raw cookie token is never sent to D1; only its SHA-256 hash is used.
 * Returns true only when an active session row was changed.
 */
export async function revokeAccountSession(request, db, now = Date.now()) {
  if (!request || typeof request.headers?.get !== "function" ||
      !db || typeof db.prepare !== "function" || !Number.isSafeInteger(now)) return false;
  const token = readAccountSessionToken(request.headers.get("Cookie") || "");
  if (!token) return false;
  const tokenHash = await hashSessionToken(token);
  const result = await db.prepare(
    "UPDATE account_sessions SET revoked_at = ? " +
    "WHERE token_hash = ? AND revoked_at IS NULL"
  ).bind(now, tokenHash).run();
  const changes = result?.meta?.changes ?? result?.changes ?? 0;
  return Number.isSafeInteger(changes) && changes > 0;
}


// Fixed dummy PBKDF2 record keeps unknown-email lookups doing comparable work.
// Its password is not an account credential and must never be used for login.
const DUMMY_ACCOUNT_PASSWORD_HASH =
  "pbkdf2-sha256$310000$AAECAwQFBgcICQoLDA0ODw$h-A5x2HmDus6qerfdummYtNHBZ-p5p5bMWjRTsn4tpc";

/**
 * Verify email/password against an account record without revealing whether
 * the email exists, is pending, disabled, or unverified. Returns only user ID.
 * This helper does not create sessions or expose a public login route.
 */
export async function verifyAccountCredentials(emailValue, password, db, now = Date.now()) {
  const email = normalizeAccountEmail(emailValue);
  if (!email || !isAccountPasswordLengthValid(password) ||
      !db || typeof db.prepare !== "function" || !Number.isSafeInteger(now) || now < 0) return null;

  const user = await db.prepare(
    "SELECT id, password_hash, status, email_verified_at FROM users " +
    "WHERE email_normalized = ? LIMIT 1"
  ).bind(email).first();

  const storedHash = typeof user?.password_hash === "string" &&
    user.password_hash.length <= 256 &&
    user.password_hash.startsWith("pbkdf2-sha256$")
      ? user.password_hash
      : DUMMY_ACCOUNT_PASSWORD_HASH;
  const passwordMatches = await verifyPassword(password, storedHash);
  if (!user || !passwordMatches || user.status !== "active" ||
      !Number.isSafeInteger(user.email_verified_at) || user.email_verified_at > now) return null;
  return { userId: user.id };
}


/**
 * Create a bounded server-side session only for an active, verified account.
 * The raw token is returned once for the HttpOnly cookie; only its SHA-256
 * digest is inserted into D1. The default lifetime is eight hours.
 */
export async function createAccountSession(userId, db, now = Date.now(), maxAgeSeconds = 28800) {
  if (typeof userId !== "string" || !userId || userId.length > 128 ||
      !db || typeof db.prepare !== "function" ||
      !Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1 || maxAgeSeconds > 604800) {
    return null;
  }

  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const expiresAt = now + maxAgeSeconds * 1000;
  if (!Number.isSafeInteger(expiresAt)) return null;

  const result = await db.prepare(
    "INSERT INTO account_sessions (token_hash, user_id, created_at, expires_at, last_seen_at) " +
    "SELECT ?, ?, ?, ?, ? WHERE EXISTS (" +
    "SELECT 1 FROM users WHERE id = ? AND status = 'active' " +
    "AND email_verified_at IS NOT NULL AND email_verified_at <= ?)"
  ).bind(tokenHash, userId, now, expiresAt, now, userId, now).run();

  const changes = result?.meta?.changes ?? result?.changes ?? 0;
  if (!Number.isSafeInteger(changes) || changes !== 1) return null;
  return { token, cookie: buildAccountSessionCookie(token, maxAgeSeconds), expiresAt };
}


/**
 * Verify credentials and create a session for the same active, verified user.
 * Returns null for every credential/account rejection; database failures are
 * allowed to throw so the Worker can log them and return a generic 503.
 */
export async function loginAccount(email, password, db, now = Date.now(), maxAgeSeconds = 28800) {
  if (!Number.isSafeInteger(now) || now < 0) return null;
  const account = await verifyAccountCredentials(email, password, db, now);
  if (!account) return null;
  const session = await createAccountSession(account.userId, db, now, maxAgeSeconds);
  if (!session) return null;
  return { userId: account.userId, ...session };
}


/**
 * Atomically consume a valid one-time verification or reset token.
 * The conditional UPDATE is the single-use gate: concurrent requests can
 * receive a user ID at most once. Only the token hash is sent to D1.
 */
export async function consumeOneTimeToken(token, expectedPurpose, db, now = Date.now()) {
  if (!["verify_email", "password_reset"].includes(expectedPurpose) ||
      typeof db?.prepare !== "function" || !Number.isSafeInteger(now) || now < 0) {
    return null;
  }
  let tokenHash;
  try {
    tokenHash = await hashOneTimeToken(token);
  } catch {
    return null;
  }
  const maximumAge = expectedPurpose === "verify_email"
    ? EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS
    : PASSWORD_RESET_TOKEN_MAX_AGE_MS;
  let record;
  try {
    record = await db.prepare(
      "UPDATE account_tokens SET consumed_at = ? " +
      "WHERE token_hash = ? AND purpose = ? AND consumed_at IS NULL " +
      "AND created_at <= ? AND expires_at > ? AND expires_at > created_at " +
      "AND expires_at - created_at <= ? " +
      "RETURNING user_id, purpose, created_at, expires_at, consumed_at"
    ).bind(now, tokenHash, expectedPurpose, now, now, maximumAge).first();
  } catch {
    return null;
  }

  if (!isOneTimeTokenRecordActive({
    ...record,
    consumed_at: null
  }, expectedPurpose, now)) return null;
  if (record.consumed_at !== now) return null;
  return { userId: record.user_id, purpose: record.purpose };
}


/**
 * Issue a bounded one-time email-verification or password-reset token.
 * Eligibility is checked in the INSERT itself; only the token hash is stored.
 * Email delivery is deliberately left to a separately configured provider.
 */
export async function issueOneTimeToken(userId, purpose, db, now = Date.now()) {
  if (typeof userId !== "string" || !userId || userId.length > 128 ||
      !["verify_email", "password_reset"].includes(purpose) ||
      typeof db?.prepare !== "function" || !Number.isSafeInteger(now) || now < 0) {
    return null;
  }

  const maximumAge = purpose === "verify_email"
    ? EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS
    : PASSWORD_RESET_TOKEN_MAX_AGE_MS;
  let token;
  let tokenHash;
  try {
    token = createOneTimeToken();
    tokenHash = await hashOneTimeToken(token);
  } catch {
    return null;
  }
  const expiresAt = now + maximumAge;
  if (!Number.isSafeInteger(expiresAt)) return null;

  const eligibility = purpose === "verify_email"
    ? "status = 'pending' AND email_verified_at IS NULL"
    : "status = 'active' AND email_verified_at IS NOT NULL AND email_verified_at <= ?";
  const values = purpose === "verify_email"
    ? [tokenHash, userId, purpose, now, expiresAt, userId]
    : [tokenHash, userId, purpose, now, expiresAt, userId, now];
  let result;
  try {
    result = await db.prepare(
      "INSERT INTO account_tokens (token_hash, user_id, purpose, created_at, expires_at) " +
      "SELECT ?, ?, ?, ?, ? FROM users WHERE id = ? AND " + eligibility
    ).bind(...values).run();
  } catch {
    return null;
  }

  const changes = result?.meta?.changes ?? result?.changes ?? 0;
  if (!Number.isSafeInteger(changes) || changes !== 1) return null;
  return { token, purpose, expiresAt };
}


/**
 * Verify a pending account's email with a single-use token.
 * D1 batch runs both conditional updates transactionally: activate the account
 * only for a valid unused verification token, then consume that token.
 */
export async function verifyAccountEmail(token, db, now = Date.now()) {
  if (typeof db?.batch !== "function" || !Number.isSafeInteger(now) || now < 0) {
    return null;
  }
  let tokenHash;
  try {
    tokenHash = await hashOneTimeToken(token);
  } catch {
    return null;
  }
  const maxAge = EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS;
  let results;
  try {
    results = await db.batch([
      db.prepare(
        "UPDATE users SET status = 'active', email_verified_at = ?, updated_at = ? " +
        "WHERE id = (SELECT user_id FROM account_tokens " +
        "WHERE token_hash = ? AND purpose = 'verify_email' AND consumed_at IS NULL " +
        "AND created_at <= ? AND expires_at > ? AND expires_at > created_at " +
        "AND expires_at - created_at <= ?) " +
        "AND status = 'pending' AND email_verified_at IS NULL"
      ).bind(now, now, tokenHash, now, now, maxAge),
      db.prepare(
        "UPDATE account_tokens SET consumed_at = ? " +
        "WHERE token_hash = ? AND purpose = 'verify_email' AND consumed_at IS NULL " +
        "AND changes() = 1 " +
        "AND EXISTS (SELECT 1 FROM users WHERE users.id = account_tokens.user_id " +
        "AND users.status = 'active' AND users.email_verified_at = ?)"
      ).bind(now, tokenHash, now)
    ]);
  } catch {
    return null;
  }
  const activated = results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0;
  const consumed = results?.[1]?.meta?.changes ?? results?.[1]?.changes ?? 0;
  if (activated !== 1 || consumed !== 1) return null;
  return { verified: true };
}


/**
 * Reset an active, verified account password with a valid single-use token.
 * The token is consumed first; the password update then targets only the
 * account bound to that consumed token. A failed update burns the token safely.
 */
export async function resetAccountPassword(token, newPassword, db, now = Date.now()) {
  if (typeof db?.batch !== "function" || !Number.isSafeInteger(now) || now < 0 ||
      !isAccountPasswordLengthValid(newPassword)) {
    return null;
  }
  let tokenHash;
  let passwordHash;
  try {
    tokenHash = await hashOneTimeToken(token);
    passwordHash = await hashPassword(newPassword);
  } catch {
    return null;
  }

  const maxAge = PASSWORD_RESET_TOKEN_MAX_AGE_MS;
  let results;
  try {
    results = await db.batch([
      db.prepare(
        "UPDATE account_tokens SET consumed_at = ? " +
        "WHERE token_hash = ? AND purpose = 'password_reset' AND consumed_at IS NULL " +
        "AND created_at <= ? AND expires_at > ? AND expires_at > created_at " +
        "AND expires_at - created_at <= ? " +
        "AND EXISTS (SELECT 1 FROM users WHERE users.id = account_tokens.user_id " +
        "AND users.status = 'active' AND users.email_verified_at IS NOT NULL " +
        "AND users.email_verified_at <= ?)"
      ).bind(now, tokenHash, now, now, maxAge, now),
      db.prepare(
        "UPDATE users SET password_hash = ?, updated_at = ? " +
        "WHERE id = (SELECT user_id FROM account_tokens " +
        "WHERE token_hash = ? AND purpose = 'password_reset' AND consumed_at = ?) " +
        "AND status = 'active' AND email_verified_at IS NOT NULL AND email_verified_at <= ?"
      ).bind(passwordHash, now, tokenHash, now, now),
      db.prepare(
        "UPDATE account_sessions SET revoked_at = ? WHERE user_id = (" +
        "SELECT user_id FROM account_tokens WHERE token_hash = ? " +
        "AND purpose = 'password_reset' AND consumed_at = ?) AND revoked_at IS NULL"
      ).bind(now, tokenHash, now)
    ]);
  } catch {
    return null;
  }
  const consumed = results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0;
  const updated = results?.[1]?.meta?.changes ?? results?.[1]?.changes ?? 0;
  if (consumed !== 1 || updated !== 1) return null;
  return { passwordReset: true };
}



/**
 * Prepare a new pending account, its first business, owner membership and
 * verification token as one D1 batch. The caller must deliver the returned
 * raw token through a verified email provider before exposing registration.
 * No session is created until the email address is verified.
 */
export async function registerAccount(emailValue, password, businessName, db, now = Date.now()) {
  const emailNormalized = normalizeAccountEmail(emailValue);
  const email = typeof emailValue === "string" ? emailValue.trim() : "";
  const name = typeof businessName === "string" ? businessName.trim() : "";
  if (!emailNormalized || !isAccountPasswordLengthValid(password) ||
      !name || name.length > 160 || typeof db?.batch !== "function" ||
      typeof db?.prepare !== "function" || !Number.isSafeInteger(now) || now < 0) {
    return null;
  }

  let passwordHash;
  let token;
  let tokenHash;
  try {
    passwordHash = await hashPassword(password);
    token = createOneTimeToken();
    tokenHash = await hashOneTimeToken(token);
  } catch {
    return null;
  }

  const userId = crypto.randomUUID();
  const businessId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  const expiresAt = now + EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS;
  if (!Number.isSafeInteger(expiresAt)) return null;

  let results;
  try {
    results = await db.batch([
    db.prepare(
      "INSERT INTO users (id, email, email_normalized, password_hash, status, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, 'pending', ?, ?)"
    ).bind(userId, email, emailNormalized, passwordHash, now, now),
    db.prepare(
      "INSERT INTO businesses (id, name, status) VALUES (?, ?, 'active')"
    ).bind(businessId, name),
    db.prepare(
      "INSERT INTO business_memberships (id, user_id, business_id, role, created_at) " +
      "VALUES (?, ?, ?, 'owner', ?)"
    ).bind(membershipId, userId, businessId, now),
    db.prepare(
      "INSERT INTO account_tokens (token_hash, user_id, purpose, created_at, expires_at) " +
      "VALUES (?, ?, 'verify_email', ?, ?)"
    ).bind(tokenHash, userId, now, expiresAt)
    ]);
  } catch {
    return null;
  }

  const changes = results?.map(result => result?.meta?.changes ?? result?.changes ?? 0);
  if (!Array.isArray(changes) || changes.length !== 4 ||
      changes.some(count => count !== 1)) return null;

  return { userId, businessId, businessName: name, verificationToken: token, verificationExpiresAt: expiresAt };
}


/**
 * Create a single-use password-reset token for an existing active, verified
 * account. Returns the raw token once for an external email-delivery layer.
 * Callers must return the same public response for unknown and known emails.
 */
export async function issuePasswordResetToken(emailValue, db, now = Date.now()) {
  const email = normalizeAccountEmail(emailValue);
  if (!email || typeof db?.prepare !== "function" ||
      typeof db?.batch !== "function" || !Number.isSafeInteger(now) || now < 0) {
    return null;
  }

  let user;
  try {
    user = await db.prepare(
      "SELECT id, status, email_verified_at FROM users WHERE email_normalized = ? LIMIT 1"
    ).bind(email).first();
  } catch {
    return null;
  }
  if (!user || user.status !== "active" ||
      !Number.isSafeInteger(user.email_verified_at) ||
      user.email_verified_at > now) return null;

  let token;
  let tokenHash;
  try {
    token = createOneTimeToken();
    tokenHash = await hashOneTimeToken(token);
  } catch {
    return null;
  }

  const expiresAt = now + PASSWORD_RESET_TOKEN_MAX_AGE_MS;
  if (!Number.isSafeInteger(expiresAt)) return null;

  let results;
  try {
    results = await db.batch([
      db.prepare(
        "INSERT INTO account_tokens (token_hash, user_id, purpose, created_at, expires_at) " +
        "SELECT ?, id, 'password_reset', ?, ? FROM users " +
        "WHERE id = ? AND status = 'active' AND email_verified_at IS NOT NULL " +
        "AND email_verified_at <= ?"
      ).bind(tokenHash, now, expiresAt, user.id, now),
      db.prepare(
        "UPDATE account_tokens SET consumed_at = ? WHERE user_id = ? " +
        "AND purpose = 'password_reset' AND consumed_at IS NULL AND token_hash <> ? " +
        "AND EXISTS (SELECT 1 FROM account_tokens WHERE token_hash = ? " +
        "AND user_id = ? AND purpose = 'password_reset' AND consumed_at IS NULL)"
      ).bind(now, user.id, tokenHash, tokenHash, user.id)
    ]);
  } catch {
    return null;
  }
  const inserted = results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0;
  if (inserted !== 1) return null;

  return { userId: user.id, token, expiresAt };
}


/**
 * Issue a fresh verification token for a pending account.
 * Replaces earlier unused verification tokens and rechecks eligibility in
 * the INSERT statement. The caller must send the raw token via email.
 */
export async function issueEmailVerificationToken(emailValue, db, now = Date.now()) {
  const email = normalizeAccountEmail(emailValue);
  if (!email || typeof db?.prepare !== "function" ||
      typeof db?.batch !== "function" || !Number.isSafeInteger(now) || now < 0) {
    return null;
  }

  let user;
  try {
    user = await db.prepare(
      "SELECT id, status, email_verified_at FROM users WHERE email_normalized = ? LIMIT 1"
    ).bind(email).first();
  } catch {
    return null;
  }
  if (!user || user.status !== "pending" || user.email_verified_at != null) return null;

  let token;
  let tokenHash;
  try {
    token = createOneTimeToken();
    tokenHash = await hashOneTimeToken(token);
  } catch {
    return null;
  }

  const expiresAt = now + EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS;
  if (!Number.isSafeInteger(expiresAt)) return null;

  let results;
  try {
    results = await db.batch([
      db.prepare(
        "INSERT INTO account_tokens (token_hash, user_id, purpose, created_at, expires_at) " +
        "SELECT ?, id, 'verify_email', ?, ? FROM users " +
        "WHERE id = ? AND status = 'pending' AND email_verified_at IS NULL"
      ).bind(tokenHash, now, expiresAt, user.id),
      db.prepare(
        "UPDATE account_tokens SET consumed_at = ? WHERE user_id = ? " +
        "AND purpose = 'verify_email' AND consumed_at IS NULL AND token_hash <> ? " +
        "AND EXISTS (SELECT 1 FROM account_tokens WHERE token_hash = ? " +
        "AND user_id = ? AND purpose = 'verify_email' AND consumed_at IS NULL)"
      ).bind(now, user.id, tokenHash, tokenHash, user.id)
    ]);
  } catch {
    return null;
  }
  const inserted = results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0;
  if (inserted !== 1) return null;

  return { userId: user.id, token, expiresAt };
}


const ACCOUNT_RATE_LIMIT_SCOPES = new Set([
  "register",
  "login",
  "verify_email",
  "resend_verification",
  "password_reset"
]);

/**
 * Atomically consume one application-level rate-limit attempt.
 * The subject (normalized email or client IP) is HMAC-SHA-256 pseudonymized
 * with a dedicated secret before it reaches D1. Returns { allowed, remaining,
 * resetAt } or null on bad input. Never reuse the OpenRouter API key here.
 */
export async function consumeAccountRateLimit(
  db, scope, subject, secret, now = Date.now(), windowMs = 60_000, maxAttempts = 5
) {
  if (!ACCOUNT_RATE_LIMIT_SCOPES.has(scope) ||
      typeof subject !== "string" || !subject.trim() || subject.length > 512 ||
      typeof secret !== "string" || secret.length < 32 || secret.length > 256 ||
      typeof db?.prepare !== "function" ||
      !Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1_000 || windowMs > 86_400_000 ||
      !Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 1_000) {
    return null;
  }

  const windowStart = Math.floor(now / windowMs) * windowMs;
  const windowEnd = windowStart + windowMs;
  if (!Number.isSafeInteger(windowEnd)) return null;

  const hmacKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const subjectDigest = await crypto.subtle.sign(
    "HMAC",
    hmacKey,
    new TextEncoder().encode(`${scope}:${subject.trim().toLowerCase()}`)
  );
  const subjectHash = [...new Uint8Array(subjectDigest)]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
  const row = await db.prepare(
    "INSERT INTO account_rate_limits " +
    "(scope, subject_hash, window_start, window_end, attempt_count, updated_at) " +
    "VALUES (?, ?, ?, ?, 1, ?) " +
    "ON CONFLICT(scope, subject_hash, window_start) DO UPDATE SET " +
    "attempt_count = account_rate_limits.attempt_count + 1, " +
    "updated_at = excluded.updated_at " +
    "WHERE account_rate_limits.attempt_count < ? " +
    "RETURNING attempt_count, window_end"
  ).bind(scope, subjectHash, windowStart, windowEnd, now, maxAttempts).first();

  if (!row) return { allowed: false, remaining: 0, resetAt: windowEnd };
  if (!Number.isSafeInteger(row.attempt_count) ||
      row.attempt_count < 1 || row.attempt_count > maxAttempts ||
      row.window_end !== windowEnd) {
    return null;
  }
  return {
    allowed: true,
    remaining: maxAttempts - row.attempt_count,
    resetAt: row.window_end
  };
}


/**
 * Fail-closed wrapper for future public account routes.
 * Any invalid input, missing result, cryptographic error, or D1 failure denies
 * the request. Callers must not turn a denied result into an allow decision.
 */
export async function checkAccountRateLimit(
  db, scope, subject, secret, now = Date.now(), windowMs = 60_000, maxAttempts = 5
) {
  try {
    const result = await consumeAccountRateLimit(
      db, scope, subject, secret, now, windowMs, maxAttempts
    );
    if (!result || result.allowed !== true) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: Number.isSafeInteger(result?.resetAt) ? result.resetAt : null
      };
    }
    return result;
  } catch {
    return { allowed: false, remaining: 0, resetAt: null };
  }
}


/**
 * Enforce the same account-auth action against multiple independent subjects,
 * such as both normalized email and trusted client IP. Every subject is
 * pseudonymized by checkAccountRateLimit before storage. Invalid input or any
 * storage/crypto failure denies the complete action.
 */
export async function checkAccountRateLimitSubjects(
  db, scope, subjects, secret, now = Date.now(), windowMs = 60_000, maxAttempts = 5
) {
  if (!ACCOUNT_RATE_LIMIT_SCOPES.has(scope) ||
      !Array.isArray(subjects) || subjects.length < 2 || subjects.length > 4 ||
      subjects.some(subject => typeof subject !== "string" ||
        !subject.trim() || subject.length > 512) ||
      new Set(subjects.map(subject => subject.trim().toLowerCase())).size !== subjects.length ||
      typeof secret !== "string" || secret.length < 32 || secret.length > 256 ||
      typeof db?.prepare !== "function" ||
      !Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1_000 || windowMs > 86_400_000 ||
      !Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 1_000) {
    return { allowed: false, remaining: 0, resetAt: null };
  }

  try {
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const windowEnd = windowStart + windowMs;
    if (!Number.isSafeInteger(windowEnd)) {
      return { allowed: false, remaining: 0, resetAt: null };
    }

    const hmacKey = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
    );
    const hashes = [];
    for (const subject of subjects) {
      const digest = await crypto.subtle.sign(
        "HMAC", hmacKey,
        new TextEncoder().encode(`${scope}:${subject.trim().toLowerCase()}`)
      );
      hashes.push([...new Uint8Array(digest)]
        .map(byte => byte.toString(16).padStart(2, "0")).join(""));
    }

    // One SQLite statement checks every bucket before changing any bucket.
    // If even one subject is already capped, the statement writes nothing.
    const values = subjects.map(() => "(?, ?, ?, ?, ?)").join(", ");
    const sql =
      "WITH incoming(scope, subject_hash, window_start, window_end, updated_at) AS " +
      "(VALUES " + values + "), eligible AS (" +
      "SELECT 1 WHERE NOT EXISTS (" +
      "SELECT 1 FROM account_rate_limits current JOIN incoming i " +
      "ON current.scope = i.scope AND current.subject_hash = i.subject_hash " +
      "AND current.window_start = i.window_start " +
      "WHERE current.attempt_count >= ?" +
      ")) INSERT INTO account_rate_limits " +
      "(scope, subject_hash, window_start, window_end, attempt_count, updated_at) " +
      "SELECT scope, subject_hash, window_start, window_end, 1, updated_at " +
      "FROM incoming WHERE EXISTS (SELECT 1 FROM eligible) " +
      "ON CONFLICT(scope, subject_hash, window_start) DO UPDATE SET " +
      "attempt_count = account_rate_limits.attempt_count + 1, " +
      "updated_at = excluded.updated_at " +
      "WHERE account_rate_limits.attempt_count < ? " +
      "RETURNING scope, subject_hash, attempt_count, window_end";
    const bindings = [];
    for (const hash of hashes) {
      bindings.push(scope, hash, windowStart, windowEnd, now);
    }
    bindings.push(maxAttempts, maxAttempts);

    const result = await db.prepare(sql).bind(...bindings).all();
    const rows = result?.results;
    if (!Array.isArray(rows) || rows.length !== subjects.length) {
      return { allowed: false, remaining: 0, resetAt: windowEnd };
    }

    const expectedHashes = new Set(hashes);
    let remaining = maxAttempts;
    for (const row of rows) {
      if (row?.scope !== scope || !expectedHashes.delete(row.subject_hash) ||
          !Number.isSafeInteger(row.attempt_count) ||
          row.attempt_count < 1 || row.attempt_count > maxAttempts ||
          row.window_end !== windowEnd) {
        return { allowed: false, remaining: 0, resetAt: windowEnd };
      }
      remaining = Math.min(remaining, maxAttempts - row.attempt_count);
    }
    if (expectedHashes.size !== 0) {
      return { allowed: false, remaining: 0, resetAt: windowEnd };
    }
    return { allowed: true, remaining, resetAt: windowEnd };
  } catch {
    return { allowed: false, remaining: 0, resetAt: null };
  }
}


/**
 * Remove a bounded batch of expired account rate-limit buckets.
 * Intended for a future scheduled maintenance task; never called per request.
 */
export async function pruneExpiredAccountRateLimits(db, now = Date.now(), maxRows = 500) {
  if (typeof db?.prepare !== "function" ||
      !Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(maxRows) || maxRows < 1 || maxRows > 1_000) {
    return null;
  }

  const result = await db.prepare(
    "DELETE FROM account_rate_limits WHERE rowid IN (" +
    "SELECT rowid FROM account_rate_limits WHERE window_end <= ? " +
    "ORDER BY window_end ASC LIMIT ?" +
    ")"
  ).bind(now, maxRows).run();

  const changes = result?.meta?.changes ?? result?.changes;
  return Number.isSafeInteger(changes) && changes >= 0 ? changes : null;
}


/**
 * Read only Cloudflare's platform-provided client IP header.
 * Never fall back to X-Forwarded-For or other client-controlled headers.
 * The caller must treat null as unavailable and fail closed for IP limits.
 */
function isValidClientIp(ip) {
  // Check IPv6 first because valid IPv4-mapped IPv6 addresses contain dots.
  if (ip.includes(":")) {
    if (ip.includes("%")) return false;
    try {
      const parsed = new URL("http://[" + ip + "]/");
      return parsed.hostname.startsWith("[") && parsed.hostname.endsWith("]");
    } catch {
      return false;
    }
  }
  const parts = ip.split(".");
  return parts.length === 4 && parts.every(part =>
    /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255
  );
}

export function getTrustedClientIp(request) {
  if (!request || typeof request.headers?.get !== "function") return null;
  const value = request.headers.get("CF-Connecting-IP");
  if (typeof value !== "string") return null;
  const ip = value.trim();
  if (!ip || ip.length > 45 || /[\s,]/.test(ip) || !isValidClientIp(ip)) return null;
  return ip.toLowerCase();
}

/**
 * Build the required independent email and Cloudflare-IP subjects for public
 * account actions. Returns null if either value is unavailable or invalid;
 * callers must not silently downgrade to a single-subject limit.
 */
export function buildAccountRateLimitSubjects(request, emailValue) {
  const email = normalizeAccountEmail(emailValue);
  const ip = getTrustedClientIp(request);
  if (!email || !ip) return null;
  return [email, ip];
}

/**
 * Route-ready fail-closed limiter: derive both required subjects from the
 * request and email, then enforce both buckets. Missing secret, trusted IP,
 * database or malformed input always denies; callers must check allowed.
 */
export async function checkAccountRequestRateLimit(
  request, emailValue, db, scope, secret, now = Date.now(), windowMs = 60_000, maxAttempts = 5
) {
  try {
    if (typeof secret !== "string" || secret.length < 32 || secret.length > 256) {
      return { allowed: false, remaining: 0, resetAt: null };
    }
    const subjects = buildAccountRateLimitSubjects(request, emailValue);
    if (!subjects) return { allowed: false, remaining: 0, resetAt: null };
    return await checkAccountRateLimitSubjects(
      db, scope, subjects, secret, now, windowMs, maxAttempts
    );
  } catch {
    return { allowed: false, remaining: 0, resetAt: null };
  }
}
