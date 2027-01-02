// AFRICA OF HOPE — secure invoice / receipt PDF endpoint.
// POST { action: "pdf", type: "invoice"|"receipt", id, format?, download? }
// Authenticates the caller's Supabase session, checks ownership or finance
// permission, builds the PDF server-side and returns application/pdf bytes.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  financePdfFilename,
  renderFinancePdf,
  type FinanceDocumentData,
  type FinancePdfFormat,
} from "../_shared/financePdf.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "Content-Disposition",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!url || !anonKey || !serviceKey) return json({ error: "server_not_configured" }, 500);

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "not_authenticated" }, 401);

    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: authData, error: authError } = await caller.auth.getUser();
    if (authError || !authData?.user) return json({ error: "not_authenticated" }, 401);
    const user = authData.user;

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "pdf");
    const type = String(body?.type ?? "").toLowerCase();
    const id = String(body?.id ?? "");
    const format = String(body?.format ?? "a4").toLowerCase() as FinancePdfFormat;
    const download = body?.download === true;

    if (action !== "pdf") return json({ error: "invalid_action" }, 400);
    if (type !== "invoice" && type !== "receipt") return json({ error: "invalid_document_type" }, 400);
    if (!UUID_RE.test(id)) return json({ error: "invalid_document_id" }, 400);
    if (!["a4", "a5", "thermal"].includes(format)) return json({ error: "invalid_format" }, 400);

    const admin = createClient(url, serviceKey);

    const hasPermission = async (perm: string): Promise<boolean> => {
      const { data, error } = await caller.rpc("has_permission", { perm });
      return !error && data === true;
    };

    const isFinanceStaff = (await hasPermission("fees.view")) || (await hasPermission("fees.manage"));
    const { data: context, error: contextError } = await admin.rpc("_finance_document_context", {
      p_type: type,
      p_id: id,
    });
    if (contextError) throw contextError;
    if (!context || typeof context !== "object") return json({ error: "document_not_found" }, 404);

    const doc = context as FinanceDocumentData;
    const ownsDocument = String(doc.studentId ?? "") === user.id;
    if (!isFinanceStaff && !ownsDocument) return json({ error: "forbidden" }, 403);

    const pdfBytes = await renderFinancePdf(doc, { format });

    // Store a private copy for later use; a storage failure must not block the PDF.
    const path = `finance/${type}/${id}-${format}.pdf`;
    try {
      await admin.storage.from("documents").upload(path, pdfBytes, {
        contentType: "application/pdf",
        upsert: true,
      });
      const table = type === "invoice" ? "finance_invoices" : "finance_receipts";
      await admin.from(table).update({ pdf_path: path }).eq("id", id);
    } catch (storageError) {
      console.error("finance pdf storage failed", storageError instanceof Error ? storageError.name : "error");
    }

    const filename = financePdfFilename(doc);
    return new Response(pdfBytes, {
      status: 200,
      headers: {
        ...cors,
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("finance-documents failed", error);
    return json({ error: "unable_to_generate_pdf" }, 500);
  }
});
