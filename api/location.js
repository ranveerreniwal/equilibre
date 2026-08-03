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

// backend/routes/location.ts
var location_exports = {};
__export(location_exports, {
  GET: () => GET,
  OPTIONS: () => OPTIONS,
  POST: () => POST
});
module.exports = __toCommonJS(location_exports);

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

// backend/routes/location.ts
async function handlePOST(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const pResult = await readJsonWithLimit(req, 1024);
  if (!pResult.ok) return json({ error: pResult.error }, pResult.status);
  const p = pResult.data;
  if (typeof p.lat !== "number" || typeof p.lng !== "number") {
    return json({ error: "lat and lng are required numbers." }, 400);
  }
  if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) {
    return json({ error: "Coordinates out of range." }, 400);
  }
  const { error } = await authed.db.rpc("record_location", {
    p_lat: p.lat,
    p_lng: p.lng,
    p_accuracy: p.accuracy ?? null
  });
  if (error) return badRequest(error);
  return json({ ok: true }, 201);
}
async function handleGET(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const url = new URL(req.url);
  const childId = url.searchParams.get("childId");
  if (!childId) return json({ error: "childId query param required." }, 400);
  const { data, error } = await authed.db.from("child_locations").select("lat, lng, accuracy_m, captured_at").eq("user_id", childId).order("captured_at", { ascending: false }).limit(1);
  if (error) {
    return serverError("location GET", error, "Could not load location right now.");
  }
  if (!data || data.length === 0) {
    return json({ shared: false, message: "No location shared, or sharing is off." });
  }
  return json({ shared: true, location: data[0] });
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
