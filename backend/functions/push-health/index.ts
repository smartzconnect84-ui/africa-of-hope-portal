// Copy of the deployed `push-health` function (recovered from the live
// deployment). Diagnostic only: it reports which OneSignal key scheme the
// stored key is accepted by. It returns no secret values and is gated by the
// internal dispatch token.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-push-dispatch",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

function sameToken(a, b) {
  const l = new TextEncoder().encode(a);
  const r = new TextEncoder().encode(b);
  let d = l.length ^ r.length;
  for (let i = 0; i < Math.max(l.length, r.length); i++) d |= (l[i] ?? 0) ^ (r[i] ?? 0);
  return d === 0;
}

async function probe(url, auth) {
  try {
    const res = await fetch(url, { headers: { Authorization: auth, Accept: "application/json" } });
    const text = await res.text();
    return { status: res.status, body: text.slice(0, 200) };
  } catch (e) {
    return { status: 0, body: e instanceof Error ? e.message : "network error" };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return json({ error: "Server misconfigured" }, 500);
  const admin = createClient(supabaseUrl, serviceKey);

  const given = req.headers.get("x-push-dispatch") ?? "";
  const { data } = await admin.from("push_dispatch_token").select("token").limit(1).maybeSingle();
  const expected = String(data?.token ?? "");
  if (!expected || !sameToken(given, expected)) return json({ error: "Unauthorized" }, 401);

  const appId = (Deno.env.get("ONESIGNAL_APP_ID") ?? "").trim();
  const raw = Deno.env.get("ONESIGNAL_REST_API_KEY") ?? "";
  const key = raw.trim();
  if (!appId || !key) {
    return json({ error: "OneSignal credentials missing", hasAppId: !!appId, hasKey: !!key }, 503);
  }

  const modern = await probe(`https://api.onesignal.com/apps/${appId}`, `Key ${key}`);
  const legacy = await probe(`https://onesignal.com/api/v1/apps/${appId}`, `Basic ${key}`);
  return json({
    appIdLength: appId.length,
    keyLength: key.length,
    osV2AppKey: key.startsWith("os_v2_app_"),
    whitespaceOrQuotesStripped: raw !== key || /^[\s"']|[\s"']$/.test(raw),
    modernKeyScheme: modern,
    legacyBasicScheme: legacy,
    verdict: modern.status === 200 ? "modern-key-ok" : legacy.status === 200 ? "legacy-key-ok" : "key-rejected",
  });
});
