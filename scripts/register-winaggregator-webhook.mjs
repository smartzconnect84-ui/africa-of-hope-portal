#!/usr/bin/env node
/**
 * Check the deployed WINLIB payment-result webhook endpoint.
 *
 * WINLIB webhook endpoints are managed in the WINLIB dashboard (Webhooks page).
 * The dashboard OpenAPI allows creating endpoints only with a dashboard
 * session, not with a merchant API key, so this script cannot register the
 * endpoint. It verifies the public callback URL instead.
 *
 * Steps:
 *   1. In the WINLIB dashboard, set the enabled webhook URL to the URL printed
 *      below. Disable any duplicate endpoint; do not create another one.
 *   2. Copy that endpoint's signing secret into Supabase Edge Function Secrets
 *      as WINLIB_WEBHOOK_SECRET.
 *   3. Save the wk_test_ or wk_live_ API secret key as WINLIB_API_KEY.
 *   4. Run this script again: it must answer 200 with "configured": true.
 *
 * Usage:
 *   node scripts/register-winaggregator-webhook.mjs [callback-url]
 *
 * Secrets are never read or printed by this script.
 */

const DEFAULT_URL = "https://gatnzfjpuokopqyksqoy.supabase.co/functions/v1/winaggregator-webhook";
const callbackUrl = process.argv[2] || DEFAULT_URL;

if (!callbackUrl.startsWith("https://")) {
  console.error("[winlib] callback_url must be a public https URL.");
  process.exit(1);
}

console.log(`[winlib] Dashboard webhook URL: ${callbackUrl}`);
console.log("[winlib] Save the endpoint signing secret as WINLIB_WEBHOOK_SECRET in Supabase Secrets.");

let res;
try {
  res = await fetch(callbackUrl, { headers: { accept: "application/json" } });
} catch (error) {
  console.error(`[winlib] Endpoint unreachable: ${error instanceof Error ? error.message : "error"}`);
  process.exit(1);
}

const text = await res.text();
let health = null;
try {
  health = JSON.parse(text);
} catch {
  /* non-JSON answer */
}

console.log(`[winlib] Health check: HTTP ${res.status} ${text.slice(0, 400)}`);

if (!res.ok) {
  console.error("[winlib] The webhook endpoint did not answer 200.");
  process.exit(1);
}
if (health && health.configured === false) {
  console.error(
    "[winlib] The endpoint is reachable but not configured. Set WINLIB_WEBHOOK_SECRET and a valid WINLIB_API_KEY (wk_test_ or wk_live_).",
  );
  process.exit(1);
}
console.log("[winlib] Webhook endpoint is reachable and configured.");
