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

// backend/routes/location.ts
async function POST(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  let p;
  try {
    p = await req.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }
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
  if (error) return json({ error: error.message.replace(/^.*?:\s*/, "") }, 400);
  return json({ ok: true }, 201);
}
async function GET(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const url = new URL(req.url);
  const childId = url.searchParams.get("childId");
  if (!childId) return json({ error: "childId query param required." }, 400);
  const { data, error } = await authed.db.from("child_locations").select("lat, lng, accuracy_m, captured_at").eq("user_id", childId).order("captured_at", { ascending: false }).limit(1);
  if (error) return json({ error: error.message }, 500);
  if (!data || data.length === 0) {
    return json({ shared: false, message: "No location shared, or sharing is off." });
  }
  return json({ shared: true, location: data[0] });
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GET,
  POST
});
