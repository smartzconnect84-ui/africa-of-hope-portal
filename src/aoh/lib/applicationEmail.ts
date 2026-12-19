import { supabase } from "@/aoh/integrations/supabase/client";

export type ApplicationEmailStatus =
  | "ok"
  | "invalid"
  | "account_exists"
  | "staff_application_exists"
  | "unknown";

export type ApplicationPurpose = "student" | "staff";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Asks the database whether this email is free for a student or staff
 * application. One email can only hold one account and one staff application.
 * Falls back to "ok" when the migration is not applied yet so the existing
 * auth and unique checks still protect the flow.
 */
export async function checkApplicationEmail(
  email: string,
  purpose: ApplicationPurpose,
): Promise<ApplicationEmailStatus> {
  const clean = email.trim().toLowerCase();
  if (!EMAIL_RE.test(clean)) return "invalid";
  try {
    const { data, error } = await supabase.rpc("application_email_check", {
      p_email: clean,
      p_purpose: purpose,
    });
    if (error) return "ok";
    const status = String(data ?? "ok");
    if (
      status === "ok" ||
      status === "invalid" ||
      status === "account_exists" ||
      status === "staff_application_exists"
    ) {
      return status;
    }
    return "ok";
  } catch {
    return "ok";
  }
}

export function applicationEmailMessage(status: ApplicationEmailStatus): string {
  if (status === "invalid") return "Enter a valid email address.";
  if (status === "staff_application_exists") {
    return "This email already has a staff application. One email can only be used for one application (student or staff). Contact the school office to change it.";
  }
  return "An account with this email already exists. One email can only be used for one account (Student, Admin or Staff) — please sign in instead. To change the email on an existing account, contact the school office at your request.";
}
