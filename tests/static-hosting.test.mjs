import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(path, "utf8");

test("Worker static homepage opens the real BotNexa landing page on the same origin", () => {
  const html = read("public/index.html");
  assert.ok(html.includes('const destination = "./welcome.html" + window.location.search + window.location.hash;'));
  assert.match(html, /window\.location\.replace\(destination\);/);
  assert.ok(html.includes('href="https://mfiqoo-sketch.github.io/botnexa/"'));
  assert.doesNotMatch(html, /<meta http-equiv="refresh"/);
});

test("Worker static landing page uses same-origin API and admin routes", () => {
  const html = read("public/welcome.html");
  assert.ok(html.includes('const API_BASE="";'));
  assert.ok(html.includes('const API_URL=`${API_BASE}/api/chat`;'));
  assert.ok(html.includes('href="/admin"'));
  assert.doesNotMatch(html, /botnexa-api\.mfiqoo\.workers\.dev/);
});

test("Worker static workspace uses same-origin admin routes and local assets", () => {
  const html = read("public/workspace.html");
  assert.ok(html.includes('href="/admin"'));
  assert.ok(html.includes('href="/admin/customization"'));
  assert.equal((html.match(/https:\/\/botnexa-api\.mfiqoo\.workers\.dev\/account-ai-studio\.html/g) || []).length, 1, "Cloud AI Studio must open on the Worker origin for same-origin account cookies.");
  assert.doesNotMatch(html.replace("https://botnexa-api.mfiqoo.workers.dev/account-ai-studio.html", ""), /botnexa-api\.mfiqoo\.workers\.dev/);
  for (const asset of ["red-neon-workspace.css", "premium-ui.css", "icon.svg", "manifest.webmanifest"]) {
    assert.ok(fs.existsSync("public/" + asset), "Missing workspace asset: " + asset);
  }
});

test("All landing, workspace, PWA, and assistant assets are staged under the Worker assets directory", () => {
  for (const asset of [
    "_headers", "index.html", "welcome.html", "workspace.html", "privacy.html", "business-export.html", "business-inbox.html",
    "icon.svg", "manifest.webmanifest", "service-worker.js", "account-ai-studio.html",
    "premium-ui.css", "reference-redesign.css", "red-neon-workspace.css",
    "piper-urdu.js", "remsy-avatar.svg"
  ]) {
    assert.ok(fs.existsSync("public/" + asset), "Missing Worker static asset: " + asset);
  }
  const landing = read("public/welcome.html");
  for (const asset of ["premium-ui.css", "reference-redesign.css", "piper-urdu.js", "remsy-avatar.svg"]) {
    assert.ok(landing.includes(asset), "Landing page no longer references " + asset);
  }
});

test("Business data export is staged as a standalone private account tool", () => {
  const html = read("public/business-export.html");
  assert.match(html, /name="robots" content="noindex,nofollow"/);
  assert.match(html, /const endpoint=\(id,suffix\)=>"\.\/account\/businesses\/"\+encodeURIComponent\(id\)\+suffix/);
  assert.match(html, /credentials:"same-origin"/);
});

test("Wrangler serves static pages directly and runs only API/admin/account paths through the Worker first", () => {
  const config = JSON.parse(read("wrangler.jsonc"));
  assert.equal(config.assets?.directory, "./public");
  assert.equal(config.assets?.binding, "ASSETS");
  for (const route of ["/api/*", "/admin*", "/account/*"]) {
    assert.ok(config.assets?.run_worker_first?.includes(route), "Missing Worker-first route: " + route);
  }
  assert.equal(config.assets?.run_worker_first?.includes("/*"), false);
  assert.equal(config.assets?.run_worker_first?.includes("/"), false);
  const preview = read("wrangler.preview.jsonc");
  assert.ok(preview.includes('"directory": "./public"'));
  assert.ok(preview.includes('"binding": "ASSETS"'));
});

test("PWA shell cache includes the staged landing, workspace, and both stylesheet versions", () => {
  const worker = read("public/service-worker.js");
  assert.match(worker, /botnexa-shell-v28/);
  for (const path of [
    'new URL("welcome.html", APP_BASE).href',
    'new URL("workspace.html", APP_BASE).href',
    'new URL("privacy.html", APP_BASE).href',
    'new URL("premium-ui.css?v=16", APP_BASE).href',
    'new URL("red-neon-workspace.css?v=5", APP_BASE).href'
  ]) assert.ok(worker.includes(path), "PWA shell cache missing " + path);
});


test("Worker static assets receive baseline browser security headers", () => {
  const headers = read("public/_headers");
  for (const expected of [
    "X-Content-Type-Options: nosniff",
    "X-Frame-Options: DENY",
    "Referrer-Policy: no-referrer",
    "Permissions-Policy: camera=(), geolocation=(), microphone=(self)",
    "Cross-Origin-Resource-Policy: same-origin",
    "X-Robots-Tag: noindex"
  ]) assert.ok(headers.includes(expected), "Missing static security header: " + expected);
});

test("Worker-hosted frontend stays synchronized with canonical source files", () => {
  const pairs = [
    ["privacy.html", "public/privacy.html"],
    ["premium-ui.css", "public/premium-ui.css"],
    ["reference-redesign.css", "public/reference-redesign.css"],
    ["red-neon-workspace.css", "public/red-neon-workspace.css"],
    ["piper-urdu.js", "public/piper-urdu.js"],
    ["manifest.webmanifest", "public/manifest.webmanifest"]
  ];
  for (const [source, staged] of pairs) {
    assert.equal(read(staged), read(source), "Worker asset drifted from " + source);
  }

  const landing = read("welcome.html")
    .replace('<link rel="preconnect" href="https://botnexa-api.mfiqoo.workers.dev" crossorigin>\n', "")
    .replace('<link rel="dns-prefetch" href="//botnexa-api.mfiqoo.workers.dev">\n', "")
    .replace('href="https://botnexa-api.mfiqoo.workers.dev/admin" target="_blank" rel="noopener"', 'href="/admin"')
    .replace('const API_BASE=location.hostname==="mfiqoo-sketch.github.io"?"https://botnexa-api.mfiqoo.workers.dev":"";', 'const API_BASE="";');
  assert.equal(read("public/welcome.html"), landing, "Worker landing page has drifted from welcome.html");

  const workspace = read("workspace.html")
    .replaceAll('href="https://botnexa-api.mfiqoo.workers.dev/admin" target="_blank" rel="noopener"', 'href="/admin"')
    .replaceAll('href="https://botnexa-api.mfiqoo.workers.dev/admin/customization" target="_blank" rel="noopener"', 'href="/admin/customization"');
  assert.equal(read("public/workspace.html"), workspace, "Worker workspace has drifted from workspace.html");

  assert.equal(read("public/service-worker.js"), read("service-worker.js"), "Worker service worker has drifted from service-worker.js");
});


test("Manual isolated preview deployment smoke-tests same-origin pages, assets, and headers", () => {
  const workflow = read(".github/workflows/worker-preview-deploy.yml");
  for (const asset of [
    "welcome.html", "workspace.html", "privacy.html", "manifest.webmanifest",
    "service-worker.js", "icon.svg", "premium-ui.css", "red-neon-workspace.css",
    "reference-redesign.css", "piper-urdu.js", "remsy-avatar.svg"
  ]) assert.ok(workflow.includes(asset), "Preview smoke test missing " + asset);
  for (const header of [
    "x-content-type-options: nosniff",
    "x-frame-options: DENY",
    "referrer-policy: no-referrer",
    "cross-origin-resource-policy: same-origin"
  ]) assert.ok(workflow.includes('"' + header + '"'), "Preview smoke test missing header " + header);
  assert.ok(workflow.includes('grep -Fq \'const API_BASE="";\''));
  assert.ok(workflow.includes('grep -Fq \'href="/admin/customization"\''));
});

test("Preview smoke test checks isolated D1 health before exercising AI", () => {
  const workflow = read(".github/workflows/worker-preview-deploy.yml");
  assert.ok(workflow.includes('"$PREVIEW_URL/api/health"'));
  assert.ok(workflow.includes('.status == "online" and .database == "connected"'));
  assert.ok(workflow.indexOf('"$PREVIEW_URL/api/health"') < workflow.indexOf('"$PREVIEW_URL/api/chat"'));
});

test("Preview smoke test checks HTML root and protected admin login routes", () => {
  const workflow = read(".github/workflows/worker-preview-deploy.yml");
  assert.ok(workflow.includes("home_type"));
  assert.ok(workflow.includes("'text/html'"));
  assert.ok(workflow.includes("for route in admin admin/customization"));
  assert.ok(workflow.includes("'BotNexa Admin'"));
  assert.ok(workflow.includes('action="/admin/login"'));
});

test("Preview root content-type check strips only carriage returns", () => {
  const workflow = read(".github/workflows/worker-preview-deploy.yml");
  assert.ok(workflow.includes(String.raw`tr -d '\r'`));
  assert.ok(!workflow.includes(String.raw`tr -d '\\r'`));
});

test("Service workers never cache authenticated Admin or Account navigations", () => {
  for (const path of ["service-worker.js", "public/service-worker.js"]) {
    const source = read(path);
    assert.ok(source.includes('const CACHE_NAME = "botnexa-shell-v28";'));
    assert.ok(source.includes('const PRIVATE_ROUTE_PREFIXES = ["admin", "account"].map(route => new URL(route, APP_BASE).pathname.replace(/\\/$/, ""));'));
    assert.ok(source.includes('PRIVATE_ROUTE_PREFIXES.some(prefix => url.pathname === prefix || url.pathname.startsWith(prefix + "/"))'));
    assert.ok(source.includes('fetch(new Request(request, { cache: "no-store" }))'));
    assert.ok(source.indexOf("Never cache authenticated Admin or Account navigations") < source.indexOf('if (request.mode === "navigate")'));
  }
});

test("Service worker private routes are scoped to the app base path", () => {
  for (const path of ["service-worker.js", "public/service-worker.js"]) {
    const source = read(path);
    assert.ok(source.includes('new URL(route, APP_BASE).pathname.replace(/\\/$/, "")'));
    assert.ok(source.includes('url.pathname.startsWith(prefix + "/")'));
  }
});

test("Remsy launcher uses a compact silver icon without a decorative ring or blue brand tile", () => {
  for (const path of ["welcome.html", "public/welcome.html"]) {
    const html = read(path);
    assert.ok(html.includes("color:#dce3eb;background:transparent;box-shadow:none"));
    assert.ok(html.includes(".launcher-ring{display:none}"));
    assert.ok(html.includes("filter:drop-shadow(0 0 7px #d5dce655)"));
    assert.ok(html.includes("display:grid!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important"));
    assert.doesNotMatch(html, /button#launcher \{display:none!important/);
    assert.doesNotMatch(html, /forceStyle\(document\.getElementById\("launcher"\),\{display:"none"/);
    assert.doesNotMatch(html, /background:#0b1428;border:1px solid #45638f/);
  }
});


test("Workspace keeps Admin access out of the quick-navigation list", () => {
  for (const path of ["workspace.html", "public/workspace.html"]) {
    const html = read(path);
    assert.doesNotMatch(html, /class="nav admin-nav"/);
    assert.doesNotMatch(html, /<span>Admin console<\/span>/i);
  }
});

test("Worker-hosted HTML pages do not reference missing same-origin files", () => {
  const pages = ["index.html", "welcome.html", "workspace.html", "privacy.html"];
  const workerRoutes = new Set(["/admin", "/admin/", "/admin/customization"]);
  for (const page of pages) {
    const html = read("public/" + page);
    const references = [...html.matchAll(/(?:src|href|poster)=["']([^"']+)["']/g)].map(match => match[1]);
    for (const reference of references) {
      if (!reference || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) continue;
      const resolved = new URL(reference, "https://botnexa-preview.invalid/" + page);
      if (workerRoutes.has(resolved.pathname) || resolved.pathname.startsWith("/api/")) continue;
      const relativePath = resolved.pathname === "/" ? "index.html" : resolved.pathname.replace(/^\//, "");
      assert.ok(
        fs.existsSync("public/" + relativePath),
        page + " references missing Worker asset: " + reference
      );
    }
  }
});


test("Workspace business records are explicitly device-local and use guarded browser persistence", () => {
  for (const path of ["workspace.html", "public/workspace.html"]) {
    const html = read(path);
    assert.ok(html.includes('const recordsKey="botnexa-business-records-v1";'));
    assert.ok(html.includes('localStorage.setItem(recordsKey,JSON.stringify(businessRecords))'));
    assert.ok(html.includes("Local-first business records."));
    assert.ok(html.includes("device-only storage until secure account"));
    assert.ok(html.includes("if(!saveBusinessRecords())"));
    assert.ok(html.includes('data-export-records'));
    assert.ok(html.includes('workspaceBackupFile'));
    for (const type of ["services", "customers", "orders", "inventory", "finance", "projects"]) {
      assert.ok(html.includes('data-record-form="' + type + '"'), path + " is missing the " + type + " record form.");
      assert.ok(html.includes('data-record-edit="' + type + '"') || html.includes("data-record-edit"), path + " is missing record editing.");
    }
  }
});

test("Workspace record validation rejects invalid amounts and required business fields before saving", () => {
  const html = read("workspace.html");
  const start = html.indexOf('document.querySelectorAll("[data-record-form]")');
  const end = html.indexOf('document.querySelectorAll("[data-cancel-edit]")', start);
  assert.ok(start >= 0 && end > start, "Business record form handler was not found.");
  const handler = html.slice(start, end);
  for (const check of [
    'if(!Number.isFinite(value)||value<0)',
    'if(type==="finance"&&(!data.amount||data.amount<=0))',
    'if(type==="inventory"&&data.quantity==null)',
    'if(type==="orders"&&data.amount==null)',
    'if(type==="services"&&!data.name)',
    'if(type==="customers"&&!data.name)',
    'if(type==="orders"&&!data.orderNo)',
    'if(type==="finance"&&!data.category)',
    'if(type==="finance"&&!data.date)',
    'if(type==="projects"&&!data.name)'
  ]) assert.ok(handler.includes(check), "Missing validation: " + check);
});

test("AI Studio labels drafts as local and does not claim draft creation is live AI generation", () => {
  for (const path of ["workspace.html", "public/workspace.html"]) {
    const html = read(path);
    assert.ok(html.includes('const cloneStoreKey="botnexa-ai-clones-v1";'));
    assert.ok(html.includes('localStorage.setItem(cloneStoreKey,JSON.stringify(clones))'));
    assert.ok(html.includes("AI draft created on this device."));
    assert.ok(html.includes("Knowledge draft saved on this device."));
    assert.ok(html.includes("Maximum 30 local drafts reached."));
    assert.ok(html.includes("Only .txt and .md files are supported in this version."));
  }
});

test("File Analysis is a local text inspection tool and enforces file size and type limits", () => {
  const html = read("workspace.html");
  const start = html.indexOf('const analysisFile=document.getElementById("analysisFile")');
  const end = html.indexOf('function renderAnalysisMatches', start);
  assert.ok(start >= 0 && end > start, "Local file analysis handler was not found.");
  const handler = html.slice(start, end);
  assert.ok(handler.includes("file.size>2*1024*1024"));
  assert.ok(handler.includes('[".txt",".md"]'));
  assert.ok(handler.includes("await file.text()"));
  assert.ok(handler.includes("Read locally"));
  assert.doesNotMatch(handler, /fetch\s*\(|XMLHttpRequest|sendBeacon/);
});


test("Dashboard KPI cards are wired to the local business-record counters and net balance", () => {
  for (const path of ["workspace.html", "public/workspace.html"]) {
    const html = read(path);
    for (const id of ["dashboardCustomerCount", "dashboardOrderCount", "dashboardNetFinance", "dashboardStockCount"]) {
      assert.ok(html.includes('id="' + id + '"'), path + " is missing KPI target " + id);
    }
    assert.ok(html.includes("<span>Open orders</span>"));
    assert.ok(html.includes("<span>Net balance</span>"));
    assert.ok(html.includes('setText("dashboardCustomerCount",businessRecords.customers.length.toLocaleString())'));
    assert.ok(html.includes('setText("dashboardOrderCount",businessRecords.orders.filter(x=>!["completed","cancelled"].includes(x.status)).length.toLocaleString())'));
    assert.ok(html.includes('setText("dashboardStockCount",businessRecords.inventory.length.toLocaleString())'));
    assert.ok(html.includes('setText("dashboardNetFinance",money(income-expenses))'));
  }
});


test("Admin business preview links use the active Worker origin instead of a hard-coded production site", () => {
  const worker = read("worker.js");
  assert.ok(worker.includes('const url=location.origin+"/?businessId="+encodeURIComponent(businessId);'));
  assert.ok(!worker.includes('const url="https://mfiqoo-sketch.github.io/botnexa/?businessId="'));
});

test("Shared UI foundation uses the approved crimson accent in hosted and public stylesheets", () => {
  for (const path of ["premium-ui.css", "public/premium-ui.css"]) {
    const css = read(path);
    assert.match(css, /--bnx-accent:\s*#d91e46/i, path + " is missing the approved crimson accent token.");
    assert.doesNotMatch(css, /#c4b18b/i, path + " contains the retired gold accent.");
  }
});

test("Remsy remains the sole assistant identity across customer-facing and Worker chat surfaces", () => {
  for (const path of [
    "welcome.html", "workspace.html", "public/welcome.html", "public/workspace.html", "worker.js"
  ]) {
    const source = read(path);
    assert.match(source, /\bRemsy\b/, path + " is missing the Remsy assistant identity.");
    assert.doesNotMatch(source, /\b(?:Emmy|Ramsey|Sophia)\b/i, path + " contains a legacy assistant identity.");
  }
});
test("Workspace final contrast pass keeps links silver and primary accents crimson", () => {
  const css = read("premium-ui.css");
  assert.match(css, /--bnx-accent:\s*#d91e46!important/i);
  assert.match(css, /\.main a:not\(\.btn\):not\(\.nav\):not\(\.app-tile\)[\s\S]*?color:#d7dde5!important/i);
  assert.match(css, /\.bnx-dashboard-kicker[\s\S]*?color:#d91e46!important/i);
});
test("Hosted and public workspace HTML load the final contrast guard after legacy styles", () => {
  for (const path of ["workspace.html", "public/workspace.html"]) {
    const html = read(path);
    assert.match(html, /id="bnx-final-workspace-contrast-guard"/);
    assert.match(html, /id="bnx-final-blue-neutralization"/);
    assert.ok(html.indexOf('id="bnx-remsy-arrow-contrast-fix"') > html.lastIndexOf("<style"));
    assert.ok(html.indexOf('id="bnx-neutral-silver-final-override"') < html.indexOf('id="bnx-remsy-arrow-contrast-fix"'));
    assert.match(html, /\.bnx-module-card > i[\s\S]*?color:#d91e46!important/);
    assert.match(html, /color:#d7dde5!important/);
    assert.match(html, /background:#d91e46!important/);
  }
});
test("Final dashboard blue-neutralization pass covers header, module links and status labels", () => {
  for (const path of ["workspace.html", "public/workspace.html"]) {
    const html = read(path);
    assert.match(html, /id="bnx-final-blue-neutralization"/);
    assert.match(html, /header\.workspace-topbar\.bnx-reference-header[\s\S]*?color:#d0d0d0!important/);
    assert.match(html, /\.app-launcher \.app-tile[\s\S]*?color:#d0d0d0!important/);
    assert.match(html, /\.bnx-dashboard-status[\s\S]*?color:#d0d0d0!important/);
    assert.match(html, /\.bnx-module-grid \.bnx-module-card[\s\S]*?color:#d0d0d0!important/);
    assert.match(html, /\.bnx-reference-nav a[\s\S]*?color:#d0d0d0!important/);
  }
});
