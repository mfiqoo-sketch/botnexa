import { chromium } from "playwright";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:3000";
const email = process.env.SEED_ADMIN_EMAIL;
const password = process.env.SEED_ADMIN_PASSWORD;
const tenantSlug = process.env.SEED_TENANT_SLUG;

if (!email || !password || !tenantSlug) throw new Error("Browser QA seed credentials are required.");

const browser = await chromium.launch({ headless: true });
const failures = [];
const results = [];
const modules = ["identity", "chat", "multimodal", "knowledge", "support", "language", "personality", "studio", "security", "analytics", "embed", "admin", "rules"];

async function check(name, fn) {
  try { await fn(); results.push({ name, status: "passed" }); }
  catch (error) { failures.push({ name, error: error instanceof Error ? error.message : String(error) }); }
}

async function signIn(page) {
  await page.goto(`${baseURL}/login`, { waitUntil: "networkidle" });
  await page.getByLabel("Workspace ID").fill(tenantSlug);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill(password);
  const loginResponsePromise = page.waitForResponse((response) =>
    response.url().includes("/api/auth/login") && response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "SIGN IN" }).click();
  const loginResponse = await loginResponsePromise;
  const loginBody = await loginResponse.json().catch(() => ({}));
  const cookies = await page.context().cookies(baseURL);
  console.log("Login API:", loginResponse.status(), JSON.stringify(loginBody), "Session cookie:", cookies.some((cookie) => cookie.name === "botnexa_session"));
  if (!loginResponse.ok()) throw new Error(`Login API failed (${loginResponse.status()}): ${JSON.stringify(loginBody)}`);
  try {
    await page.waitForURL("**/workspace", { timeout: 15000 });
  } catch {
    const alert = await page.locator('[role="alert"]').allTextContents();
    throw new Error(`Workspace redirect failed; current URL: ${page.url()}; alerts: ${alert.join(" | ")}; cookies: ${cookies.map((cookie) => cookie.name).join(",")}`);
  }
  await page.getByRole("heading", { name: "Remsy AI Dashboard" }).waitFor();
}

try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
  await check("Desktop login and dashboard", async () => {
    await signIn(desktop);
    await desktop.screenshot({ path: "artifacts/enterprise-dashboard-desktop.png", fullPage: true });
    const links = await desktop.locator('a[href^="/workspace/"]').evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
    for (const slug of modules) {
      if (!links.includes(`/workspace/${slug}`)) throw new Error(`Missing dashboard route: ${slug}`);
    }
    const overflow = await desktop.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (overflow) throw new Error("Desktop dashboard has horizontal overflow.");
  });

  await check("Desktop module route navigation", async () => {
    for (const slug of modules) {
      await desktop.goto(`${baseURL}/workspace/${slug}`, { waitUntil: "domcontentloaded" });
      if (desktop.url().includes("/login")) throw new Error(`Module ${slug} redirected to login.`);
      await desktop.locator("main").waitFor();
    }
  });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });
  await check("Mobile login and dashboard layout", async () => {
    await signIn(mobile);
    await mobile.screenshot({ path: "artifacts/enterprise-dashboard-mobile.png" });
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    if (overflow) throw new Error("Mobile dashboard has horizontal overflow.");
    const mobileGeometry = await mobile.evaluate(() => {
      const scroller = document.querySelector("main > div");
      const bottomNav = document.querySelector("main > nav");
      if (!scroller || !bottomNav) return null;
      const content = scroller.getBoundingClientRect();
      const nav = bottomNav.getBoundingClientRect();
      return { contentBottom: content.bottom, navTop: nav.top, navVisible: nav.top < window.innerHeight && nav.bottom >= window.innerHeight - 1 };
    });
    if (!mobileGeometry || mobileGeometry.contentBottom > mobileGeometry.navTop + 1 || !mobileGeometry.navVisible) {
      throw new Error(`Mobile bottom navigation overlaps the content viewport: ${JSON.stringify(mobileGeometry)}`);
    }
    const scroller = mobile.locator("main > div");
    await scroller.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await mobile.waitForTimeout(150);
    await mobile.screenshot({ path: "artifacts/enterprise-dashboard-mobile-bottom.png" });
    await mobile.getByRole("link", { name: /Chat/ }).first().click();
    await mobile.getByRole("heading", { name: "How can Remsy help?" }).waitFor();
    await mobile.screenshot({ path: "artifacts/enterprise-chat-mobile.png", fullPage: true });
  });

  await check("Unauthenticated workspace protection", async () => {
    const guest = await browser.newPage({ ignoreHTTPSErrors: true });
    await guest.goto(`${baseURL}/workspace`, { waitUntil: "domcontentloaded" });
    await guest.waitForURL("**/login");
    await guest.close();
  });
} finally {
  await browser.close();
}

const report = { results, failures, passed: results.length, failed: failures.length };
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exitCode = 1;
