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
  assert.doesNotMatch(html, /botnexa-api\.mfiqoo\.workers\.dev/);
  for (const asset of ["red-neon-workspace.css", "premium-ui.css", "icon.svg", "manifest.webmanifest"]) {
    assert.ok(fs.existsSync("public/" + asset), "Missing workspace asset: " + asset);
  }
});

test("All landing, workspace, PWA, and assistant assets are staged under the Worker assets directory", () => {
  for (const asset of [
    "_headers", "index.html", "welcome.html", "workspace.html", "privacy.html",
    "icon.svg", "manifest.webmanifest", "service-worker.js",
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
  assert.match(worker, /botnexa-shell-v25/);
  for (const path of [
    'new URL("welcome.html", APP_BASE).href',
    'new URL("workspace.html", APP_BASE).href',
    'new URL("privacy.html", APP_BASE).href',
    'new URL("premium-ui.css?v=16", APP_BASE).href',
    'new URL("red-neon-workspace.css?v=4", APP_BASE).href'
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
    assert.ok(source.includes('const CACHE_NAME = "botnexa-shell-v25";'));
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
    assert.doesNotMatch(html, /<span>Admin console<\\/span>/i);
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
