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

// backend/routes/letters.ts
var letters_exports = {};
__export(letters_exports, {
  GET: () => GET,
  OPTIONS: () => OPTIONS,
  POST: () => POST
});
module.exports = __toCommonJS(letters_exports);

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
function badRequest(error) {
  return json({ error: error.message.replace(/^.*?:\s*/, "") }, 400);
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

// backend/routes/letters.ts
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var MAX_REQUEST_BYTES = 64 * 1024;
async function handlePOST(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const bodyRes = await readJsonWithLimit(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const payload = bodyRes.data;
  if (payload.id && !UUID_RE.test(payload.id)) return json({ error: "Invalid letter id." }, 400);
  const photoPaths = Array.isArray(payload.photoPaths) ? payload.photoPaths.filter((p) => typeof p === "string").slice(0, 5) : [];
  const { data, error } = await authed.db.rpc("seal_letter", { p_body: payload.body ?? "", p_photo_paths: photoPaths, p_id: payload.id ?? null }).single();
  if (error) return badRequest(error);
  return json({ ok: true, unlock_at: data.unlock_at }, 201);
}
async function handleGET(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const { data, error } = await authed.db.rpc("my_letters");
  if (error) {
    return serverError("letters GET", error, "Could not load your letters. Try again in a moment.");
  }
  return json({ letters: data ?? [] });
}
var POST = withCors(handlePOST);
var GET = withCors(handleGET);
var OPTIONS = corsPreflight;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GET,
  OPTIONS,
  POST
});
