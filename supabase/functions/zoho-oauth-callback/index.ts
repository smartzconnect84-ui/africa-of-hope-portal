/**
 * AFRICA OF HOPE — `zoho-oauth-callback` Edge Function.
 *
 * Public OAuth redirect for Zoho. The school administrator opens the Zoho
 * consent link, clicks Allow, and Zoho redirects here with `code`.
 * This function exchanges the code on the server and stores the refresh
 * token in `public.zoho_oauth_state` (service-role only). An administrator
 * then copies the token into the `ZOHO_REFRESH_TOKEN` Edge Function secret.
 *
 * No user input is trusted: the code is only sent to Zoho's token endpoint
 * together with the server-side client id and secret.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const REDIRECT_URI =
  "https://gatnzfjpuokopqyksqoy.supabase.co/functions/v1/zoho-oauth-callback";

function page(title: string, message: string, ok: boolean): Response {
  const color = ok ? "#0b4a2c" : "#7f1d1d";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title></head>
<body style="font-family:system-ui,sans-serif;background:#f8fafc;margin:0;padding:32px;color:#0f172a">
<div style="max-width:560px;margin:48px auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e2e8f0">
<h1 style="margin:0 0 12px;font-size:20px;color:${color}">${title}</h1>
<p style="margin:0;line-height:1.6;font-size:15px">${message}</p>
</div></body></html>`;
  return new Response(html, {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function esc(value: string): string {
  return value.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "\"": "&quot;" }[c] as string));
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return page("Method not allowed", "Open this link in a browser.", false);
  const url = new URL(req.url);
  const error = url.searchParams.get("error") || "";
  if (error) {
    return page("Zoho did not allow access", `Zoho returned: <code>${esc(error)}</code>. Please try the link again and click Allow.`, false);
  }
  const code = (url.searchParams.get("code") || "").trim();
  if (!code) {
    return page("Missing code", "This page is the Zoho redirect. Open the consent link from the administrator.", false);
  }

  const clientId = (Deno.env.get("ZOHO_CLIENT_ID") ?? "").trim();
  const clientSecret = (Deno.env.get("ZOHO_CLIENT_SECRET") ?? "").trim();
  if (!clientId || !clientSecret) {
    return page("Zoho is not configured", "Save ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET in Supabase secrets first.", false);
  }

  const domains = ["accounts.zoho.com", "accounts.zoho.eu"];
  let refreshToken = "";
  let dc = "";
  let lastError = "";
  for (const domain of domains) {
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: REDIRECT_URI,
    });
    try {
      const res = await fetch(`https://${domain}/oauth/v2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (typeof body.refresh_token === "string" && body.refresh_token) {
        refreshToken = body.refresh_token;
        dc = domain;
        break;
      }
      lastError = typeof body.error === "string" ? body.error : `HTTP ${res.status}`;
    } catch {
      lastError = "network error";
    }
  }

  if (!refreshToken) {
    return page("Code exchange failed", `Zoho did not return a refresh token (${esc(lastError)}). Generate a new consent link and try again within a few minutes.`, false);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );
  const { error: dbError } = await supabase
    .from("zoho_oauth_state")
    .upsert({ id: 1, refresh_token: refreshToken, dc, updated_at: new Date().toISOString() });
  if (dbError) {
    return page("Storage failed", `Zoho returned a token, but it could not be stored: ${esc(dbError.message)}`, false);
  }

  return page(
    "Zoho connected",
    "The refresh token was saved on the server. You can close this tab. The administrator will now enable the Virtual Classroom.",
    true,
  );
});
