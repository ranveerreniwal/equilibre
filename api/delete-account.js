"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// backend/routes/delete-account.ts
var delete_account_exports = {};
__export(delete_account_exports, {
  OPTIONS: () => OPTIONS,
  POST: () => POST
});
module.exports = __toCommonJS(delete_account_exports);
var import_supabase_js3 = require("@supabase/supabase-js");

// backend/lib/authed.ts
var import_supabase_js = require("@supabase/supabase-js");
async function getAuthed(req) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { ok: false, status: 401, error: "Missing bearer token." };
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    return { ok: false, status: 500, error: "Server is misconfigured (missing Supabase environment variables)." };
  }
  const db = (0, import_supabase_js.createClient)(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) {
    return { ok: false, status: 401, error: "Invalid or expired session." };
  }
  return { ok: true, userId: data.user.id, email: data.user.email ?? null, db };
}
async function readJsonWithLimit(req, maxBytes) {
  if (!req.body) {
    try {
      return { ok: true, data: await req.json() };
    } catch {
      return { ok: false, status: 400, error: "Invalid JSON body." };
    }
  }
  const reader = req.body.getReader();
  const chunks = [];
  let received = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {
      });
      return { ok: false, status: 413, error: "Request too large." };
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(combined)) };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON body." };
  }
}
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "strict-transport-security": "max-age=63072000; includeSubDomains"
    }
  });
}
function serverError(context, error, clientMessage) {
  console.error(`[${context}]`, error.message);
  return json({ error: clientMessage }, 500);
}
var ALLOWED_ORIGINS = /* @__PURE__ */ new Set(["https://getequilibre.com"]);
function corsHeadersFor(req) {
  const origin = req.headers.get("origin");
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    vary: "Origin"
  };
}
function corsPreflight(req) {
  return new Response(null, { status: 204, headers: corsHeadersFor(req) });
}
function withCors(handler) {
  return async (req) => {
    const res = await handler(req);
    const extra = corsHeadersFor(req);
    if (Object.keys(extra).length === 0) return res;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  };
}

// backend/lib/supabaseAdmin.ts
var import_supabase_js2 = require("@supabase/supabase-js");
var cached;
function getAdminClient() {
  if (cached !== void 0) return cached;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    cached = null;
    return null;
  }
  cached = (0, import_supabase_js2.createClient)(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return cached;
}

// backend/routes/delete-account.ts
async function handlePOST(req) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) {
    return json({ error: "Request origin not allowed." }, 403);
  }
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const { error: rateLimitError } = await authed.db.rpc("check_account_deletion_rate_limit");
  if (rateLimitError) return json({ error: rateLimitError.message }, 429);
  const bodyResult = await readJsonWithLimit(req, 1024);
  if (!bodyResult.ok) return json({ error: bodyResult.error }, bodyResult.status);
  const body = bodyResult.data;
  if (!body.password || !authed.email) {
    return json({ error: "Password confirmation is required." }, 400);
  }
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    return json({ error: "Server is misconfigured." }, 500);
  }
  const verifyClient = (0, import_supabase_js3.createClient)(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: verifyError } = await verifyClient.auth.signInWithPassword({
    email: authed.email,
    password: body.password
  });
  if (verifyError) {
    return json({ error: "Incorrect password." }, 401);
  }
  const admin = getAdminClient();
  if (!admin) {
    return json(
      { error: "Account deletion isn't configured on the server yet. Contact support to have your account deleted manually in the meantime." },
      503
    );
  }
  await authed.db.rpc("log_security_event", { p_action: "account_deletion_requested" });
  const { error } = await admin.auth.admin.deleteUser(authed.userId);
  if (error) {
    return serverError("delete-account", error, "Could not delete your account right now. Try again in a moment.");
  }
  return json({ ok: true });
}
var POST = withCors(handlePOST);
var OPTIONS = corsPreflight;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  OPTIONS,
  POST
});
