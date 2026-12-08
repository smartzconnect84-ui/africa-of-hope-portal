#!/usr/bin/env node
/**
 * Point WinAggregator's payment-result webhook at the deployed Edge Function.
 *
 * Provider docs: POST /api/v1/webhook/config with company_name, secret_string
 * and callback_url (https only; an empty string disables delivery).
 *
 * Usage (secrets stay in the environment, never in the repo):
 *   WINAGGREGATOR_COMPANY_NAME=... WINAGGREGATOR_SECRET_STRING=... \
 *     node scripts/register-winaggregator-webhook.mjs [callback-url]
 *
 * The default callback URL is the production function endpoint.
 */
import fs from "node:fs";

const DEFAULT_URL = "https://gatnzfjpuokopqyksqoy.supabase.co/functions/v1/winaggregator-webhook";
const BASE = process.env.WINAGGREGATOR_API_BASE || "https://winaggregator-mtn.com";

function readDotEnv(key) {
  if (process.env[key]) return process.env[key].trim();
  try {
    const line = fs
      .readFileSync(".env", "utf8")
      .split("\n")
      .find((l) => l.trim().startsWith(`${key}=`));
    if (!line) return "";
    return line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  } catch {
    return "";
  }
}

const company = readDotEnv("WINAGGREGATOR_COMPANY_NAME");
const secret = readDotEnv("WINAGGREGATOR_SECRET_STRING");
const callbackUrl = process.argv[2] || DEFAULT_URL;

if (!company || !secret) {
  console.error(
    "[winaggregator] Set WINAGGREGATOR_COMPANY_NAME and WINAGGREGATOR_SECRET_STRING in the environment " +
      "(or a local .env) before registering the callback URL.",
  );
  process.exit(1);
}
if (!callbackUrl.startsWith("https://")) {
  console.error("[winaggregator] callback_url must be a public https URL.");
  process.exit(1);
}

const res = await fetch(`${BASE}/api/v1/webhook/config`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ company_name: company, secret_string: secret, callback_url: callbackUrl }),
});
const text = await res.text();
console.log(`[winaggregator] ${res.status} ${text.slice(0, 400)}`);
process.exit(res.ok ? 0 : 1);
