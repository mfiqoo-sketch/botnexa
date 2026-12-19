
const MODEL = "openai/gpt-4o-mini";
const COOKIE = "bn_admin";
const HOURS = 8;

const SYSTEM = `You are Emmy, the customer-facing AI assistant for BotNexa. Be polite, clear, concise, and helpful. Use only the business information supplied in the system message. Never invent services, prices, policies, availability, contact details, or technical fault-code meanings. If information is missing or uncertain, say so and ask a relevant follow-up question. For electrical, solar, inverter, and battery issues, prioritize safety: do not ask customers to open equipment or touch live wiring; recommend a qualified technician for internal testing. Never claim a payment or booking is completed unless verified.`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://mfiqoo-sketch.github.io",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders }
  });
}

function page(html) {
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" }
  });
}

function b64(data) {
  return btoa(String.fromCharCode(...new Uint8Array(data)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return b64(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(value)
  ));
}

async function token(env) {
  const payload = btoa(JSON.stringify({
    user: env.ADMIN_USERNAME,
    exp: Date.now() + HOURS * 3600000
  }));
  return payload + "." + await sign(payload, env.ADMIN_PASSWORD);
}

async function loggedIn(request, env) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(COOKIE + "=([^;]+)"));
  if (!match || !env.ADMIN_PASSWORD || !env.ADMIN_USERNAME) return false;

  const parts = match[1].split(".");
  if (parts.length !== 2) return false;
  if (await sign(parts[0], env.ADMIN_PASSWORD) !== parts[1]) return false;

  try {
    const p = JSON.parse(atob(parts[0]));
    return p.user === env.ADMIN_USERNAME && p.exp > Date.now();
  } catch {
    return false;
  }
}

function loginPage(error = "") {
  return `<!doctype html><meta name="viewport" content="width=device-width">
  <title>BotNexa Admin</title>
  <style>
  body{background:#10131b;color:white;font-family:Arial;display:grid;place-items:center;min-height:90vh}
  main{background:#202635;padding:25px;border-radius:14px;width:85%;max-width:360px}
  input,button{box-sizing:border-box;width:100%;padding:13px;margin:8px 0;border:0;border-radius:8px}
  button{background:#20c997;font-weight:bold}p{color:#ff8888}
  </style>
  <main><h2>BotNexa Admin</h2><p>${error}</p>
  <form method="POST" action="/admin/login">
  <input name="username" placeholder="Username" required>
  <input name="password" type="password" placeholder="Password" required>
  <button>Login</button></form></main>`;
}

function dashboard() {
  return `<!doctype html><meta name="viewport" content="width=device-width">
  <title>BotNexa Dashboard</title>
  <style>
  body{background:#10131b;color:white;font-family:Arial;padding:20px}
  main{max-width:600px;margin:auto;background:#202635;padding:20px;border-radius:14px}
  textarea,button{box-sizing:border-box;width:100%;padding:13px;margin:8px 0;border:0;border-radius:8px}
  button{background:#20c997}pre{white-space:pre-wrap;background:#111722;padding:12px}
  </style>
  <main><h2>BotNexa Dashboard</h2>
  <p>AI and Worker Dashboard</p>
  <textarea id="q" placeholder="Test your AI"></textarea>
  <button onclick="test()">Send Test Message</button>
  <pre id="out">Ready</pre>
  <p><a href="/admin/logout">Logout</a></p></main>
  <script>
  async function test(){
    const out=document.getElementById("out");
    out.textContent="Please wait...";
    try{
      const r=await fetch("/api/chat",{method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({message:document.getElementById("q").value})});
      const d=await r.json();
      out.textContent=d.reply||d.error||JSON.stringify(d);
    }catch(e){out.textContent="Connection error";}
  }
  </script>`;
}

async function chat(request, env) {
  if (!env.OPENROUTER_API_KEY) return json({ error: "AI key is not configured." }, 500);

  let body;
  try { body = await request.json(); }
  catch { return json({ error: "Invalid JSON." }, 400); }

  const input = Array.isArray(body.messages)
    ? body.messages
    : [{ role: "user", content: body.message || "" }];

  const messages = input.slice(-20).filter(m =>
    ["user", "assistant"].includes(m.role) &&
    typeof m.content === "string" &&
    m.content.length <= 4000
  );

  if (!messages.length) return json({ error: "Message is required." }, 400);

  let conversationId = body.conversationId || null;
  let businessContext = "";

  // Load trusted business knowledge from D1; never trust profile data sent by the browser.
  if (body.businessId && env.BOTNEXA_DB) {
    const business = await env.BOTNEXA_DB.prepare(
      "SELECT id, name FROM businesses WHERE id = ? AND status = 'active'"
    ).bind(body.businessId).first();

    if (!business) return json({ error: "Business not found." }, 404);
    const profile = await env.BOTNEXA_DB.prepare(
      "SELECT description, services, pricing, faq, contact, instructions FROM business_profiles WHERE business_id = ?"
    ).bind(body.businessId).first();
    if (profile) {
      businessContext = [
        "BUSINESS PROFILE (trusted data):",
        "Business name: " + business.name,
        "Description: " + (profile.description || "Not provided"),
        "Services: " + (profile.services || "Not provided"),
        "Pricing: " + (profile.pricing || "Not provided"),
        "FAQs: " + (profile.faq || "Not provided"),
        "Contact: " + (profile.contact || "Not provided"),
        "Business instructions: " + (profile.instructions || "Not provided"),
        "Use these details when relevant. Do not invent missing information."
      ].join("\n");
    }

    if (!conversationId) {
      conversationId = crypto.randomUUID();
      await env.BOTNEXA_DB.prepare(
        "INSERT INTO conversations (id,business_id,status) VALUES (?,?,'open')"
      ).bind(conversationId, body.businessId).run();
    }

    const last = messages[messages.length - 1];
    if (last.role === "user") {
      await env.BOTNEXA_DB.prepare(
        "INSERT INTO messages (id,business_id,conversation_id,role,content) VALUES (?,?,?,?,?)"
      ).bind(crypto.randomUUID(), body.businessId, conversationId,
        "user", last.content).run();
    }
  }

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://mfiqoo-sketch.github.io/botnexa/",
      "X-Title": "BotNexa"
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "system", content: SYSTEM + (businessContext ? "\\n\\n" + businessContext : "") }, ...messages]
    })
  });

  const result = await response.json();
  if (!response.ok) {
    return json({ error: result.error?.message || "AI request failed." }, 502);
  }

  const reply = result.choices?.[0]?.message?.content || "No reply received.";

  if (body.businessId && conversationId && env.BOTNEXA_DB) {
    await env.BOTNEXA_DB.prepare(
      "INSERT INTO messages (id,business_id,conversation_id,role,content) VALUES (?,?,?,?,?)"
    ).bind(crypto.randomUUID(), body.businessId, conversationId,
      "assistant", reply).run();
  }

  return json({ reply, conversationId });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (path === "/" && method === "GET") {
      return json({ name: "BotNexa", status: "online", ai: "OpenRouter" });
    }

    if (path === "/api/health" && method === "GET") {
      try {
        if (!env.BOTNEXA_DB) throw new Error("D1 binding missing");
        await env.BOTNEXA_DB.prepare("SELECT 1").first();
        return json({ status: "online", database: "connected" });
      } catch (e) {
        return json({ status: "error", database: e.message }, 500);
      }
    }

    if (path === "/api/chat" && method === "POST") {
      try { return await chat(request, env); }
      catch (e) { return json({ error: "Server error: " + e.message }, 500); }
    }

    if (path === "/admin/login" && method === "POST") {
      const form = await request.formData();
      if (form.get("username") !== env.ADMIN_USERNAME ||
          form.get("password") !== env.ADMIN_PASSWORD) {
        return page(loginPage("Incorrect username or password."));
      }

      const value = await token(env);
      return new Response(null, {
        status: 302,
        headers: {
          "Location": "/admin",
          "Set-Cookie": `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800`
        }
      });
    }

    if (path === "/admin/logout") {
      return new Response(null, {
        status: 302,
        headers: {
          "Location": "/admin/login",
          "Set-Cookie": `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`
        }
      });
    }

    if (path === "/admin" || path === "/admin/") {
      if (!await loggedIn(request, env)) return page(loginPage());
      return page(dashboard());
    }

    return json({ error: "Not found" }, 404);
  }
};
