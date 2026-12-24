import { supabase } from "../integrations/supabase/client.ts";
import type { Certificate, CertificateOverrides, CertificateStatus } from "@/aoh/types";

type Row = Record<string, unknown>;
type Client = typeof supabase;

const text = (value: unknown, fallback = "") =>
  value === null || value === undefined ? fallback : typeof value === "string" ? value : String(value);

const OVERRIDE_KEYS: (keyof CertificateOverrides)[] = [
  "holderName", "title", "completionWording", "awardTitle", "duration",
];

function mapOverrides(raw: unknown): CertificateOverrides | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const row = raw as Record<string, unknown>;
  const result: CertificateOverrides = {};
  for (const key of OVERRIDE_KEYS) {
    const value = typeof row[key] === "string" ? (row[key] as string).trim() : "";
    if (value) result[key] = value;
  }
  return Object.keys(result).length ? result : undefined;
}

/** Maps a `certificates` row (snake_case, from the RPC or a select) to the app's Certificate type. */
export function mapCertificateRow(row: Row): Certificate {
  const status: CertificateStatus =
    row.status === "Valid" ? "Valid" : row.status === "Pending Approval" ? "Pending Approval" : "Revoked";
  return {
    id: text(row.id),
    studentId: text(row.student_id),
    programId: text(row.program_id),
    serial: text(row.serial),
    issueDate: text(row.issue_date).slice(0, 10),
    honors: text(row.honors, "Pass") || "Pass",
    grade: text(row.grade),
    certificateType: text(row.certificate_type, "Certificate of Completion") || "Certificate of Completion",
    completionDate: row.completion_date ? text(row.completion_date).slice(0, 10) : undefined,
    overrides: mapOverrides(row.overrides),
    status,
    revokedAt: row.revoked_at ? text(row.revoked_at) : undefined,
    revokedBy: row.revoked_by ? text(row.revoked_by) : undefined,
    revocationReason: row.revocation_reason ? text(row.revocation_reason) : undefined,
    issuedBy: row.issued_by ? text(row.issued_by) : undefined,
    issuedByRole: row.issued_by_role ? text(row.issued_by_role) : undefined,
    approvalRequired: row.approval_required === true,
    ceoApprovedBy: row.ceo_approved_by ? text(row.ceo_approved_by) : undefined,
    ceoApprovedAt: row.ceo_approved_at ? text(row.ceo_approved_at) : undefined,
    directorApprovedBy: row.director_approved_by ? text(row.director_approved_by) : undefined,
    directorApprovedAt: row.director_approved_at ? text(row.director_approved_at) : undefined,
    approvedAt: row.approved_at ? text(row.approved_at) : undefined,
  };
}

/**
 * Turns the raw Postgres/PostgREST error into wording a staff member or student can act on.
 * Returns null when there was no error, so callers can `throw new Error(message)`.
 */
export function explainCertificateError(error: { message?: string } | null | undefined): string | null {
  if (!error) return null;
  const message = error.message ?? "";
  if (/could not find the function|function .* does not exist|schema cache/i.test(message)) {
    return "Certificate issuing is not set up on the server yet. An administrator must apply the certificate migration in supabase/migrations before certificates can be issued.";
  }
  if (/complete all approved lessons/i.test(message)) {
    return "Complete every approved lesson in this programme before claiming its certificate.";
  }
  if (/only active super admin, school admin, ceo or founder|only active school admin or super admin/i.test(message)) {
    return "Only an active Super Admin, School Admin, CEO or Founder can revoke or delete certificates.";
  }
  if (/only active super admin, school admin, ceo or founder accounts may delete/i.test(message)) {
    return "Only an active Super Admin, School Admin, CEO or Founder can delete revoked certificates.";
  }
  if (/only the ceo, founder, super admin or director of education/i.test(message)) {
    return "Only the CEO, Founder, Super Admin or Director of Education can approve certificates.";
  }
  if (/revoked certificate cannot be approved/i.test(message)) {
    return "A revoked certificate cannot be approved.";
  }
  if (/does not need approval/i.test(message)) {
    return "This certificate was issued directly and does not need approval.";
  }
  if (/certificate type/i.test(message)) {
    return "Choose one of the supported certificate types before issuing.";
  }
  if (/revocation reason/i.test(message)) {
    return "Add a revocation reason between 5 and 1000 characters.";
  }
  if (/certificate not found/i.test(message)) return "That certificate is no longer in the register. Reload and try again.";
  if (/certificate identity cannot be changed|revocation cannot be reversed/i.test(message)) {
    return "The register refused that change. Certificate identity and revocations are permanent.";
  }
  if (/not authorized|certificate staff/i.test(message)) {
    return "Your account is not allowed to issue certificates with that award class.";
  }
  if (/active signed-in account is required|the holder must be an active account/i.test(message)) {
    return "Certificate holders must be signed in with an active account.";
  }
  return message || "The certificate request failed.";
}

export interface PendingCertificateRequest {
  programId: string;
  requestedAt: string;
}

export interface CertificatesApi {
  /** Issues (or returns the existing) certificate through the checked database function. */
  issue(
    studentId: string,
    programId: string,
    honors: string,
    certificateType?: string,
    completionDate?: string,
    overrides?: CertificateOverrides,
  ): Promise<Certificate>;
  /** Approves the certificate on the caller's side (CEO side or Director of Education). */
  approve(certificateId: string): Promise<Certificate>;
  /** Administrator/leadership revocation; the database re-checks the role and requires a reason. */
  revoke(certificateId: string, reason: string): Promise<Certificate>;
  /** Permanently removes revoked records only, through the checked database function. */
  deleteRevoked(certificateIds: string[]): Promise<number>;
  /** Minimal pending status for the signed-in student's own claim requests, without certificate details. */
  pendingRequests(): Promise<PendingCertificateRequest[]>;
}

export function createCertificatesApi(client: Client): CertificatesApi {
  return {
    async issue(studentId, programId, honors, certificateType, completionDate, overrides) {
      if (!studentId || !programId) throw new Error("Choose an account and a programme first.");
      const { data, error } = await client.rpc("issue_certificate", {
        p_student_id: studentId,
        p_program_id: programId,
        p_honors: honors || "Pass",
        p_certificate_type: certificateType || "Certificate of Completion",
        p_completion_date: completionDate || null,
        p_overrides: mapOverrides(overrides) ?? null,
      });
      const message = explainCertificateError(error);
      if (message) throw new Error(message);
      if (!data) throw new Error("The server did not return the issued certificate. Reload and check the register.");
      return mapCertificateRow(data as Row);
    },

    async approve(certificateId) {
      if (!certificateId) throw new Error("Choose a certificate to approve.");
      const { data, error } = await client.rpc("approve_certificate", {
        p_certificate_id: certificateId,
      });
      const message = explainCertificateError(error);
      if (message) throw new Error(message);
      if (!data) throw new Error("The server did not return the certificate. Reload and check the register.");
      return mapCertificateRow(data as Row);
    },

    async revoke(certificateId, reason) {
      const trimmed = reason.trim();
      if (trimmed.length < 5) throw new Error("Add a revocation reason of at least 5 characters.");
      const { data, error } = await client.rpc("revoke_certificate", {
        p_certificate_id: certificateId,
        p_reason: trimmed,
      });
      const message = explainCertificateError(error);
      if (message) throw new Error(message);
      if (!data) throw new Error("The server did not confirm the revocation. Reload and check the register.");
      return mapCertificateRow(data as Row);
    },

    async deleteRevoked(certificateIds) {
      const ids = certificateIds.filter(Boolean);
      if (!ids.length) return 0;
      const { data, error } = await client.rpc("delete_revoked_certificates", { p_ids: ids });
      const message = explainCertificateError(error);
      if (message) throw new Error(message);
      return Number(data ?? 0);
    },

    async pendingRequests() {
      const { data, error } = await client.rpc("my_pending_certificate_requests");
      if (error) {
        // Older database without the helper: treat as no pending requests.
        if (/could not find the function|function .* does not exist|schema cache/i.test(error.message ?? "")) return [];
        throw new Error(explainCertificateError(error) ?? "Could not load pending certificate requests.");
      }
      return ((data ?? []) as Row[]).map((row) => ({
        programId: text(row.program_id),
        requestedAt: text(row.requested_at),
      }));
    },
  };
}

export const certificatesApi = createCertificatesApi(supabase);
