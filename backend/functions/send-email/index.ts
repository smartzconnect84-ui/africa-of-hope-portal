// Copy of the deployed `send-email` function (recovered from the live
// deployment). Sends queued rows from `email_outbox` through Resend, with
// retries, and reports queue status. Called by a cron job with a secret header
// or by a staff user with `settings.manage`.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  financePdfFilename,
  renderFinancePdf,
  type FinanceDocumentData,
} from "../_shared/financePdf.ts";

// Inlined from ../_shared/newsletter.ts (only the three helpers this worker uses).
async function sha256(value) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}

async function unsubscribeSignature(id, email, secret) {
  if (secret.length < 32) throw new Error("NEWSLETTER_TOKEN_SECRET must contain at least 32 characters");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`unsubscribe:${id}:${email.toLowerCase()}`),
  );
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

function newsletterActionUrl(siteUrl, action, params) {
  const url = new URL(siteUrl);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("PUBLIC_SITE_URL must be your HTTPS public website URL");
  }
  url.search = "";
  url.hash = `newsletter/${action}?${new URLSearchParams(params)}`;
  return url.toString();
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const BATCH_SIZE = 20;
const MAX_ATTEMPTS = 5;
const OUTBOX_STATUSES = ["queued", "sending", "retrying", "sent", "delivered", "failed", "skipped"];
const BRAND_NAME = "AFRICA OF HOPE, INC";
const BRAND_COLOR = "#0f5132";
const BRAND_LOGO_URL =
  "https://files.monstarx.app/54c3deukza/public/uploads/chat/sczxaz2gix/file_0000000009d471fdb2483f23fe455e94.png";

/**
 * Constant-time string comparison for the `x-cron-secret` header. A plain
 * `===` lets an attacker learn the secret one byte at a time from response
 * timing; this always walks a fixed number of byte positions and never
 * short-circuits on the first mismatch.
 */
function timingSafeEqual(a, b) {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const length = Math.max(aBytes.length, bBytes.length, 32);
  let diff = aBytes.length === bBytes.length ? 0 : 1;
  for (let i = 0; i < length; i++) {
    const x = i < aBytes.length ? aBytes[i] : 0;
    const y = i < bBytes.length ? bBytes[i] : 0;
    diff |= x ^ y;
  }
  return diff === 0;
}

/**
 * Strips characters that would let a user-controlled display name break out
 * of the `"Name" <email>` envelope (e.g. injecting another recipient via a
 * comma, or a header via a stray CR/LF).
 */
function sanitizeDisplayName(name) {
  return String(name ?? "").replace(/[<>",\r\n]/g, "").trim();
}

/** Escapes a value for safe interpolation into HTML. Every template field goes through this. */
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapBrand(title, bodyHtml) {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1f2a24;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f5;padding:24px 0;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
            <tr>
              <td style="background:${BRAND_COLOR};padding:20px 28px;">
                <img src="${BRAND_LOGO_URL}" alt="${escapeHtml(BRAND_NAME)} logo" width="120" style="display:block;width:120px;max-width:40%;height:auto;margin-bottom:10px;border:0;outline:none;" />
                <span style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:0.3px;">${escapeHtml(BRAND_NAME)}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 14px;font-size:18px;color:#111827;">${escapeHtml(title)}</h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;background:#f0f2f1;color:#6b7280;font-size:12px;">
                This is an automated message from ${escapeHtml(BRAND_NAME)}. Please do not reply to this email.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function detailRow(label, value) {
  return `<tr>
    <td style="padding:6px 0;color:#6b7280;font-size:13px;border-bottom:1px solid #f0f2f1;">${escapeHtml(label)}</td>
    <td style="padding:6px 0;text-align:right;font-weight:600;font-size:13px;border-bottom:1px solid #f0f2f1;">${escapeHtml(value)}</td>
  </tr>`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function financeMoney(value: unknown, currency: string): string {
  const amount = Number(value);
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${String(currency || "USD").toUpperCase()} ${safe.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function financeDate(value: unknown): string {
  if (!value) return "-";
  const raw = String(value);
  const date = /^\d{4}-\d{2}-\d{2}/.test(raw) ? new Date(`${raw.slice(0, 10)}T00:00:00Z`) : new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getUTCMonth()];
  return `${day} ${month} ${date.getUTCFullYear()}`;
}

function financeDashboardUrl(): string {
  const raw = Deno.env.get("PUBLIC_SITE_URL") || Deno.env.get("APP_URL") || "https://www.africaofhopelr.org";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("invalid");
    url.hash = "";
    url.search = "?push_view=finance-documents";
    return url.toString();
  } catch {
    return "https://www.africaofhopelr.org/?push_view=finance-documents";
  }
}

function renderFinanceTemplate(template, subject, doc: FinanceDocumentData): string {
  const name = doc.studentName || "Student";
  const institution = doc.school?.institutionName || "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES";
  const dashboard = financeDashboardUrl();
  const button = `<p style="margin:22px 0 8px"><a href="${escapeHtml(dashboard)}" style="display:inline-block;background:${BRAND_COLOR};color:#ffffff;padding:11px 18px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:600">Open my financial dashboard</a></p>`;
  const attachmentNote = `<p style="margin:14px 0 0;font-size:13px;color:#6b7280">Your official ${template === "finance_invoice" ? "invoice" : "payment receipt"} PDF is attached to this email.</p>`;

  if (template === "finance_invoice") {
    const rows = [
      detailRow("Student name", name),
      detailRow("Student ID", doc.studentNumber || "-"),
      detailRow("Programme / course", doc.programmeNames || "-"),
      detailRow("Invoice number", doc.number),
      detailRow("Total programme fees", financeMoney(doc.total, doc.currency)),
      detailRow("Amount already paid", financeMoney(doc.paid, doc.currency)),
      detailRow("Outstanding balance", financeMoney(doc.balance, doc.currency)),
      detailRow("Payment due date", financeDate(doc.dueDate)),
    ].join("");
    return wrapBrand(
      subject,
      `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#374151;">Dear ${escapeHtml(name)},</p>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#374151;">An official invoice has been issued for your programme at ${escapeHtml(institution)}. Please review the details below.</p>
      <table role="presentation" width="100%" style="border-top:1px solid #e5e7eb;">${rows}</table>
      <h2 style="margin:20px 0 8px;font-size:15px;color:#111827;">How to pay</h2>
      <p style="margin:0;font-size:14px;line-height:1.7;color:#374151;">Please use the school's approved payment channels and quote invoice number <strong>${escapeHtml(doc.number)}</strong> on every payment. You can view payment instructions and track your balance in your student dashboard.</p>
      ${button}
      ${attachmentNote}
      <p style="margin:16px 0 0;font-size:13px;color:#6b7280;">For questions about this invoice, contact the finance office at ${escapeHtml(doc.school?.email || "info@africaofhopelr.org")}.</p>
    `,
    );
  }

  const rows = [
    detailRow("Student name", name),
    detailRow("Student ID", doc.studentNumber || "-"),
    detailRow("Programme / course", doc.programmeNames || "-"),
    detailRow("Receipt number", doc.number),
    detailRow("Amount received", financeMoney(doc.amount, doc.currency)),
    detailRow("Payment method", doc.method || "-"),
    detailRow("Transaction reference", doc.reference || "-"),
    detailRow("Total amount paid to date", financeMoney(doc.paidToDate, doc.currency)),
    detailRow("Remaining balance", financeMoney(doc.balance, doc.currency)),
  ].join("");
  return wrapBrand(
    subject,
    `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#374151;">Dear ${escapeHtml(name)},</p>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#374151;">Thank you for your payment. We confirm that your payment has been verified and recorded. Your official payment receipt is below.</p>
    <table role="presentation" width="100%" style="border-top:1px solid #e5e7eb;">${rows}</table>
    ${button}
    ${attachmentNote}
    <p style="margin:16px 0 0;font-size:14px;line-height:1.7;color:#374151;">Thank you for supporting your education with ${escapeHtml(institution)}.</p>
  `,
  );
}

/** Renders one of the known templates. Falls back to the generic "notification" layout for anything else. */
function renderTemplate(template, subject, payload, financeDoc: FinanceDocumentData | null = null) {
  if ((template === "finance_invoice" || template === "finance_receipt") && financeDoc) {
    return renderFinanceTemplate(template, subject, financeDoc);
  }
  if (template === "account_registration" || template === "account_approved") {
    let portalLink = "";
    try {
      const appUrl = new URL(Deno.env.get("APP_URL") || "");
      if (appUrl.protocol === "https:" && !appUrl.username && !appUrl.password) {
        appUrl.hash = "";
        appUrl.search = "";
        portalLink = `<p style="margin-top:24px"><a href="${escapeHtml(appUrl.href)}" style="background:${BRAND_COLOR};color:white;padding:12px 18px;border-radius:8px;text-decoration:none">Visit ${escapeHtml(BRAND_NAME)}</a></p><p style="font-size:12px;color:#6b7280">Choose Login on the website. This is not a password or sign-in token.</p>`;
      }
    } catch {
      // APP_URL is missing or invalid: send the message without the button.
    }
    return wrapBrand(
      subject,
      `<p style="font-size:14px;line-height:1.7;white-space:pre-wrap">${escapeHtml(payload.body)}</p>${portalLink}`,
    );
  }

  if (template === "newsletter_confirmation") {
    const link = String(payload.confirmation_url ?? "");
    return wrapBrand(
      subject,
      `<p>Please confirm that you requested ${escapeHtml(BRAND_NAME)} newsletters.</p><p><a href="${escapeHtml(link)}">Confirm your subscription</a></p><p>This link expires after 24 hours. Ignore this email if you did not request it. No newsletter will be sent until you confirm.</p>`,
    );
  }

  if (template === "newsletter") {
    const body = String(payload.body ?? "").replaceAll("{{name}}", String(payload.recipient_name || "Reader"));
    return wrapBrand(
      subject,
      `<p style="white-space:pre-wrap;font-size:14px;line-height:1.7">${escapeHtml(body)}</p><p style="margin-top:28px;font-size:12px">You received this newsletter because you confirmed your subscription. <a href="${escapeHtml(payload.unsubscribe_url)}">Unsubscribe from newsletters</a>.</p>`,
    );
  }

  if (template === "report_card") {
    const studentName = String(payload.student_name ?? "Student");
    let portalUrl = "https://www.africaofhopelr.org/?push_view=my-grades";
    try {
      const candidate = new URL(String(payload.portal_url ?? portalUrl));
      if (candidate.protocol === "https:" && !candidate.username && !candidate.password) {
        portalUrl = candidate.toString();
      }
    } catch {
      // Use the verified public portal link.
    }
    const rows = [
      detailRow("Student name", studentName),
      detailRow("Report ID", String(payload.report_id ?? "-")),
      detailRow("Verification code", String(payload.verification_code ?? "-")),
      detailRow("Programme", String(payload.programme_title ?? "-")),
      detailRow("Academic session", String(payload.session_name ?? "-")),
      detailRow("Reporting period", String(payload.period_name ?? "-")),
      detailRow("Total score", payload.total_score != null ? `${String(payload.total_score)} / 100` : `${String(payload.percentage ?? "-")}%`),
      detailRow("Percentage", `${String(payload.percentage ?? "-")}%`),
      detailRow("Final grade", String(payload.final_grade ?? "-")),
      detailRow("Result", String(payload.result_status ?? "-")),
      detailRow("Date issued", financeDate(payload.issue_date)),
    ].join("");
    return wrapBrand(
      subject,
      `
      <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#374151;">Dear ${escapeHtml(studentName)},</p>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.7;color:#374151;">Your official report card has been approved, signed, and issued by ${escapeHtml(BRAND_NAME)}. You can view, download, and print it in the <strong>My Grades &amp; Report Cards</strong> section of your student portal.</p>
      <table role="presentation" width="100%" style="border-top:1px solid #e5e7eb;">${rows}</table>
      <p style="margin:22px 0 8px;"><a href="${escapeHtml(portalUrl)}" style="display:inline-block;background:${BRAND_COLOR};color:#ffffff;padding:11px 18px;border-radius:8px;text-decoration:none;font-size:14px;font-weight:600">Open My Grades &amp; Report Cards</a></p>
      <p style="margin:14px 0 0;font-size:13px;color:#6b7280;">Your official report card PDF is attached to this email. Keep the Report ID and Verification Code for authenticity checks.</p>
      <p style="margin:14px 0 0;font-size:13px;color:#6b7280;">If you did not expect this message, contact the registrar.</p>
    `,
    );
  }

  if (template === "payment_receipt") {
    const rows = [
      detailRow("Receipt number", payload.receipt_number),
      detailRow("Amount", `${String(payload.currency ?? "")} ${String(payload.amount ?? "")}`.trim()),
      payload.currency === "LRD" && payload.ledger_amount_usd != null
        ? detailRow("Credited to fee account", `USD ${String(payload.ledger_amount_usd)}`)
        : "",
      detailRow("Category", payload.category),
      detailRow("Method", payload.method),
      detailRow("Paid on", payload.paid_on),
      detailRow("Transaction reference", payload.transaction_reference),
    ].join("");
    return wrapBrand(
      subject,
      `
      <p style="margin:0 0 16px;font-size:14px;color:#374151;">Your mobile money payment has been confirmed. Please keep this receipt for your records.</p>
      <table role="presentation" width="100%" style="border-top:1px solid #e5e7eb;">${rows}</table>
    `,
    );
  }

  if (template === "payment_rejected") {
    const note = typeof payload.review_note === "string" ? payload.review_note.trim() : "";
    return wrapBrand(
      subject,
      `
      <p style="margin:0 0 12px;font-size:14px;color:#374151;">Your reported mobile money payment could not be confirmed.</p>
      <table role="presentation" width="100%" style="border-top:1px solid #e5e7eb;margin-bottom:12px;">
        ${detailRow("Amount", `${String(payload.currency ?? "")} ${String(payload.amount ?? "")}`.trim())}
        ${detailRow("Category", payload.category)}
        ${detailRow("Transaction reference", payload.transaction_reference)}
      </table>
      ${note ? `<p style="margin:0;font-size:14px;color:#111827;"><strong>Reviewer note:</strong> ${escapeHtml(note)}</p>` : ""}
      <p style="margin:16px 0 0;font-size:13px;color:#6b7280;">You can report the payment again with a corrected transaction reference from the Payments Center.</p>
    `,
    );
  }

  // "notification" (and any unknown template): plain escaped body, paragraphs preserved.
  const body = typeof payload.body === "string" ? payload.body : "";
  return wrapBrand(subject, `<p style="margin:0;font-size:14px;color:#374151;white-space:pre-wrap;">${escapeHtml(body)}</p>`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const cronSecret = Deno.env.get("EMAIL_CRON_SECRET") ?? "";
    const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
    const emailFrom = Deno.env.get("EMAIL_FROM") ?? "";

    // ── Auth: either a settings.manage user JWT, or the cron secret header.
    const headerCronSecret = req.headers.get("x-cron-secret") ?? "";
    let authorized =
      cronSecret.length > 0 && headerCronSecret.length > 0 && timingSafeEqual(headerCronSecret, cronSecret);
    if (!authorized) {
      const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
      if (token) {
        const caller = createClient(url, anonKey, {
          global: { headers: { Authorization: `Bearer ${token}` } },
        });
        const { data: authData } = await caller.auth.getUser();
        if (authData?.user) {
          for (const perm of ["settings.manage", "email.manage", "fees.manage"]) {
            const { data: canManage, error } = await caller.rpc("has_permission", { perm });
            if (!error && canManage === true) {
              authorized = true;
              break;
            }
          }
        }
      }
    }
    if (!authorized) return json({ error: "Not authorized" }, 401);

    const admin = createClient(url, serviceKey);

    let action = "send";
    if (req.method === "GET") {
      action = "status";
    } else {
      const body = await req.json().catch(() => ({}));
      action = String(body?.action ?? "send");
    }

    const configured = resendKey.length > 0 && emailFrom.length > 0;

    // ── Opportunistic maintenance, run on every invocation (status or send):
    // reclaim rows abandoned mid-send, and expire anything that has been
    // waiting for a provider for too long. Mirrors retry_failed_emails()'s
    // stale-`sending` reclaim and the one-off backlog sweep from migration
    // 20261014060000_payments_email_hardening.sql, so the backlog stays
    // bounded even if nobody ever calls retry_failed_emails from the portal.
    const STALE_SENDING_MINUTES = 15;
    const BACKLOG_EXPIRY_HOURS = 72;
    const staleSendingCutoff = new Date(Date.now() - STALE_SENDING_MINUTES * 60_000).toISOString();
    await admin
      .from("email_outbox")
      .update({
        status: "retrying",
        last_error: "reclaimed after being stuck in sending",
        send_after: new Date().toISOString(),
      })
      .eq("status", "sending")
      .lt("updated_at", staleSendingCutoff);

    // Only expire the backlog while no provider is configured. Once a
    // provider exists, "Retry failed" must be able to resend older rows.
    if (!configured) {
      const backlogCutoff = new Date(Date.now() - BACKLOG_EXPIRY_HOURS * 60 * 60_000).toISOString();
      await admin
        .from("email_outbox")
        .update({ status: "skipped", last_error: "expired before a provider was configured" })
        .eq("status", "queued")
        .lt("created_at", backlogCutoff);
    }

    if (action === "status") {
      const counts = {};
      for (const status of OUTBOX_STATUSES) {
        const { count } = await admin
          .from("email_outbox")
          .select("id", { count: "exact", head: true })
          .eq("status", status);
        counts[status] = count ?? 0;
      }
      return json({ configured, counts });
    }

    if (!configured) {
      const { count: queuedCount } = await admin
        .from("email_outbox")
        .select("id", { count: "exact", head: true })
        .in("status", ["queued", "retrying"]);
      return json({ configured: false, queued: queuedCount ?? 0 });
    }

    const nowIso = new Date().toISOString();
    const { data: due, error: dueError } = await admin
      .from("email_outbox")
      .select("*")
      .in("status", ["queued", "retrying"])
      .lte("send_after", nowIso)
      .order("send_after", { ascending: true })
      .limit(BATCH_SIZE);
    if (dueError) throw dueError;

    let sentCount = 0;
    let failedCount = 0;
    let requeuedCount = 0;
    const acknowledgementErrors = [];

    for (const row of due ?? []) {
      // Claim atomically so a second concurrent invocation skips this row.
      const { data: claimed } = await admin
        .from("email_outbox")
        .update({ status: "sending" })
        .eq("id", row.id)
        .in("status", ["queued", "retrying"])
        .select()
        .maybeSingle();
      if (!claimed) continue;

      const attempts = (claimed.attempts ?? 0) + 1;
      const safeToName = sanitizeDisplayName(claimed.to_name);

      try {
        const payload = { ...(claimed.payload ?? {}) };
        let unsubscribeUrl = "";

        if (claimed.template === "newsletter") {
          // Consent can be withdrawn after queueing. Re-check at delivery time.
          const { data: subscriber, error: subscriberError } = await admin
            .from("newsletter_subscribers")
            .select("id,email,name,status")
            .eq("id", payload.subscriber_id)
            .maybeSingle();
          if (subscriberError) throw subscriberError;
          if (!subscriber || subscriber.status !== "active" || subscriber.email !== claimed.to_email) {
            const { error } = await admin
              .from("email_outbox")
              .update({ status: "skipped", last_error: "Newsletter consent is no longer active" })
              .eq("id", claimed.id);
            if (error) throw error;
            continue;
          }
          const signature = await unsubscribeSignature(
            subscriber.id,
            subscriber.email,
            Deno.env.get("NEWSLETTER_TOKEN_SECRET") ?? "",
          );
          unsubscribeUrl = `${url}/functions/v1/newsletter?action=unsubscribe&id=${encodeURIComponent(subscriber.id)}&signature=${signature}`;
          payload.unsubscribe_url = unsubscribeUrl;
          payload.recipient_name = subscriber.name;
        }

        if (claimed.template === "newsletter_confirmation") {
          const { data: subscriber, error } = await admin
            .from("newsletter_subscribers")
            .select("id")
            .eq("email", claimed.to_email)
            .eq("status", "pending")
            .eq("confirmation_hash", payload.confirmation_hash)
            .gt("confirmation_expires_at", new Date().toISOString())
            .maybeSingle();
          if (error) throw error;
          if (!subscriber) {
            await admin
              .from("email_outbox")
              .update({ status: "skipped", last_error: "Confirmation link expired or superseded" })
              .eq("id", claimed.id);
            continue;
          }
          // Validate both the destination and the token against the pending record.
          // Accept older queued endpoint links as well as branded website links.
          const confirmation = new URL(String(payload.confirmation_url ?? ""));
          const legacyPrefix = `${url}/functions/v1/newsletter?action=confirm&token=`;
          const legacy = confirmation.toString().startsWith(legacyPrefix);
          const token = legacy
            ? confirmation.searchParams.get("token") ?? ""
            : new URLSearchParams(confirmation.hash.split("?")[1] ?? "").get("token") ?? "";
          if (!/^[a-f0-9]{64}$/.test(token) || (await sha256(token)) !== payload.confirmation_hash) {
            throw new Error("Invalid confirmation token");
          }
          if (
            !legacy &&
            confirmation.toString() !==
              newsletterActionUrl(Deno.env.get("PUBLIC_SITE_URL") ?? "", "confirm", { token })
          ) {
            throw new Error("Invalid confirmation URL");
          }
        }

        // Finance documents: load the trusted server-side record and build the PDF.
        let financeDoc: FinanceDocumentData | null = null;
        const attachments: Array<{ filename: string; content: string }> = [];
        if (claimed.template === "finance_invoice" || claimed.template === "finance_receipt") {
          const isInvoice = claimed.template === "finance_invoice";
          const docId = String(payload[isInvoice ? "invoice_id" : "receipt_id"] ?? "");
          if (!docId) throw new Error("Missing finance document reference");
          const { data: context, error: contextError } = await admin.rpc("_finance_document_context", {
            p_type: isInvoice ? "invoice" : "receipt",
            p_id: docId,
          });
          if (contextError) throw contextError;
          if (!context || typeof context !== "object") throw new Error("Finance document not found");
          financeDoc = context as FinanceDocumentData;
          const pdfBytes = await renderFinancePdf(financeDoc, { format: "a4" });
          attachments.push({ filename: financePdfFilename(financeDoc), content: bytesToBase64(pdfBytes) });
          try {
            const path = `finance/${isInvoice ? "invoice" : "receipt"}/${docId}-a4.pdf`;
            await admin.storage.from("documents").upload(path, pdfBytes, { contentType: "application/pdf", upsert: true });
            await admin.from(isInvoice ? "finance_invoices" : "finance_receipts").update({ pdf_path: path }).eq("id", docId);
          } catch (storageError) {
            console.error("finance pdf storage failed", storageError instanceof Error ? storageError.name : "error");
          }
        }

        if (claimed.template === "report_card") {
          const reportCardId = String(payload.report_card_id ?? "");
          if (!reportCardId) throw new Error("Missing report card reference");
          const { data: card, error: cardError } = await admin
            .from("report_cards")
            .select("id, report_id, pdf_path, status")
            .eq("id", reportCardId)
            .maybeSingle();
          if (cardError) throw cardError;
          if (!card || card.status !== "issued") throw new Error("Report card is not issued");
          if (!card.pdf_path) throw new Error("Report card PDF is not available");
          const { data: file, error: fileError } = await admin.storage.from("documents").download(card.pdf_path);
          if (fileError || !file) throw fileError ?? new Error("Report card PDF could not be loaded");
          const pdfBytes = new Uint8Array(await file.arrayBuffer());
          attachments.push({ filename: `Report-Card-${card.report_id}.pdf`, content: bytesToBase64(pdfBytes) });
        }

        const html = renderTemplate(claimed.template, claimed.subject, payload, financeDoc);
        const resendResp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `aoh-outbox-${claimed.id}`,
          },
          signal: AbortSignal.timeout(20_000),
          body: JSON.stringify({
            from: emailFrom,
            to: [safeToName ? `${safeToName} <${claimed.to_email}>` : claimed.to_email],
            subject: claimed.subject,
            html,
            ...(attachments.length ? { attachments } : {}),
            ...(unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` } } : {}),
          }),
        });
        const resendJson = await resendResp.json().catch(() => ({}));
        if (!resendResp.ok) {
          throw new Error(
            typeof resendJson?.message === "string" ? resendJson.message : `Resend responded with ${resendResp.status}`,
          );
        }

        const { error: sentError } = await admin
          .from("email_outbox")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
            provider_message_id: typeof resendJson?.id === "string" ? resendJson.id : null,
            attempts,
            last_error: null,
          })
          .eq("id", claimed.id);
        if (sentError) {
          // The provider accepted the message, so retrying the whole batch would
          // duplicate mail. Report the failed acknowledgement instead.
          console.error("email_outbox acknowledgement failed", sentError.code);
          acknowledgementErrors.push(`${claimed.id}: ${sentError.message}`);
        }
        sentCount++;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (attempts >= MAX_ATTEMPTS) {
          await admin
            .from("email_outbox")
            .update({ status: "failed", attempts, last_error: message })
            .eq("id", claimed.id);
          failedCount++;
        } else {
          const backoffMinutes = Math.min(60, 2 ** attempts);
          await admin
            .from("email_outbox")
            .update({
              status: "retrying",
              attempts,
              last_error: message,
              retry_count: attempts,
              send_after: new Date(Date.now() + backoffMinutes * 60_000).toISOString(),
            })
            .eq("id", claimed.id);
          requeuedCount++;
        }
      }
    }

    return json({
      configured: true,
      processed: (due ?? []).length,
      sent: sentCount,
      failed: failedCount,
      requeued: requeuedCount,
      acknowledged: acknowledgementErrors.length === 0,
      ...(acknowledgementErrors.length ? { acknowledgementErrors } : {}),
    });
  } catch (error) {
    console.error("send-email failed", error);
    return json({ error: "Unable to process the email outbox" }, 500);
  }
});
