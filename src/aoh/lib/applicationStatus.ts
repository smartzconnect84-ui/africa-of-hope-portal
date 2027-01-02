/**
 * Applicant status presentation model.
 *
 * The live source of truth is the existing `profiles.status` column in
 * Supabase. Current production decisions write "Active" (approved) and
 * "Suspended" (declined). The additional application states below are
 * accepted aliases so Admissions can store a more detailed status in the same
 * column without a second application record or approval workflow.
 */

export type ApplicationStatusKey =
  | "pending_review"
  | "under_review"
  | "approved"
  | "rejected"
  | "additional_information_required"
  | "awaiting_payment";

export type ApplicationStageStatus = "completed" | "in_progress" | "pending";

export interface ApplicationStatusCopy {
  key: ApplicationStatusKey;
  heading: string;
  badge: string;
  message: string;
  followUp: string;
  isReview: boolean;
}

export interface ApplicationStage {
  key:
    | "account_created"
    | "application_submitted"
    | "administrative_review"
    | "admission_decision"
    | "portal_activation"
    | "academic_registration";
  label: string;
  status: ApplicationStageStatus;
  detail: string;
}

/** Existing profile values that represent an application still in the queue. */
export const PENDING_APPLICATION_STATUSES = [
  "Draft",
  "Submitted",
  "Pending Approval",
  "Pending Review",
  "Under Review",
  "Additional Information Required",
  "Awaiting Payment",
  "Payment Verification",
] as const;

/** The standard admissions workflow shown on the public admissions page. */
export const APPLICATION_WORKFLOW_STEPS = [
  "Draft",
  "Submitted",
  "Under Review",
  "Awaiting Payment",
  "Payment Verification",
  "Approved",
  "Rejected",
  "Enrolled",
] as const;

/** Applies the standard status label to any stored profile status. */
export function workflowStatusLabel(rawStatus?: string | null, hasCohort = false): string {
  const raw = normaliseStatus(rawStatus);
  if (raw === "draft") return "Draft";
  if (["submitted", "pending approval", "pending review", "pending", "received", "application submitted"].includes(raw)) return "Submitted";
  if (["under review", "application under review", "in review", "reviewing", "evaluating", "administrative review", "review", "additional information required"].includes(raw)) return "Under Review";
  if (["awaiting payment", "payment pending", "pending payment", "conditional approval", "approved conditionally"].includes(raw)) return "Awaiting Payment";
  if (["payment verification", "payment verifying", "verifying payment"].includes(raw)) return "Payment Verification";
  if (["suspended", "rejected", "declined", "denied", "not approved", "application declined"].includes(raw)) return "Rejected";
  if (["active", "approved", "admitted", "accepted", "approved student", "enrolled"].includes(raw)) return hasCohort ? "Enrolled" : "Approved";
  return "Submitted";
}

export const APPLICATION_STATUS_COPY: Record<ApplicationStatusKey, ApplicationStatusCopy> = {
  pending_review: {
    key: "pending_review",
    heading: "APPLICATION UNDER REVIEW",
    badge: "Pending Review",
    message: "Your application has been received and is awaiting administrative review.",
    followUp: "",
    isReview: true,
  },
  under_review: {
    key: "under_review",
    heading: "APPLICATION UNDER REVIEW",
    badge: "Under Review",
    message: "Our Admissions Team is currently evaluating your application.",
    followUp: "",
    isReview: true,
  },
  approved: {
    key: "approved",
    heading: "APPLICATION APPROVED",
    badge: "Approved",
    message: "Congratulations! Your application has been approved. Your student portal is now available.",
    followUp:
      "Use the same email address and password you created your account with to access your student dashboard and continue with your academic registration.",
    isReview: false,
  },
  rejected: {
    key: "rejected",
    heading: "APPLICATION NOT APPROVED",
    badge: "Not Approved",
    message: "Your application was not approved. Please review the notification from our Admissions Team for further information.",
    followUp:
      "If you need help understanding this decision, please contact our Admissions Team for guidance.",
    isReview: false,
  },
  additional_information_required: {
    key: "additional_information_required",
    heading: "ADDITIONAL INFORMATION REQUIRED",
    badge: "Action Required",
    message: "Our Admissions Team requires additional information or documentation before proceeding.",
    followUp:
      "Please check the notification from our Admissions Team for the details of the information or documentation required. Once we receive it, your application will continue through the review process.",
    isReview: false,
  },
  awaiting_payment: {
    key: "awaiting_payment",
    heading: "AWAITING PAYMENT",
    badge: "Payment Pending",
    message: "Your application has been approved conditionally and is awaiting the required payment, where applicable.",
    followUp:
      "Please check the notification from our Admissions Team for the payment amount, method and deadline. Your student portal access will be activated once the required payment is confirmed, where applicable.",
    isReview: false,
  },
};

function normaliseStatus(rawStatus?: string | null): string {
  return String(rawStatus ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

/** Maps any stored `profiles.status` value to one of the six student-facing states. */
export function resolveApplicationState(rawStatus?: string | null): ApplicationStatusKey {
  const status = normaliseStatus(rawStatus);

  if (["active", "approved", "admitted", "accepted", "approved student", "enrolled"].includes(status)) {
    return "approved";
  }
  if (
    [
      "suspended",
      "rejected",
      "declined",
      "denied",
      "not approved",
      "application declined",
      "application rejected",
      "application not approved",
    ].includes(status)
  ) {
    return "rejected";
  }
  if (
    [
      "awaiting payment",
      "payment pending",
      "pending payment",
      "conditional approval",
      "conditionally approved",
      "approved conditionally",
      "payment verification",
      "payment verifying",
      "verifying payment",
    ].includes(status)
  ) {
    return "awaiting_payment";
  }
  if (
    [
      "additional information required",
      "additional info required",
      "additional information",
      "more information required",
      "information required",
      "documents required",
      "revision requested",
    ].includes(status)
  ) {
    return "additional_information_required";
  }
  if (
    [
      "under review",
      "application under review",
      "in review",
      "application in review",
      "reviewing",
      "evaluating",
      "administrative review",
      "review",
    ].includes(status)
  ) {
    return "under_review";
  }
  // "Pending Approval" is the existing default for every new registration.
  if (
    [
      "pending approval",
      "pending review",
      "application pending review",
      "pending",
      "received",
      "submitted",
      "application submitted",
      "draft",
      "new",
      "",
    ].includes(status)
  ) {
    return "pending_review";
  }
  return "pending_review";
}

export function getApplicationStatusCopy(rawStatus?: string | null): ApplicationStatusCopy {
  return APPLICATION_STATUS_COPY[resolveApplicationState(rawStatus)];
}

/** True while the applicant is still waiting for an admissions decision. */
export function isPendingApplicationStatus(rawStatus?: string | null): boolean {
  if (!String(rawStatus ?? "").trim()) return false;
  const state = resolveApplicationState(rawStatus);
  return (
    state === "pending_review" ||
    state === "under_review" ||
    state === "additional_information_required" ||
    state === "awaiting_payment"
  );
}

/** The six-stage tracker shown on the student application status page. */
export function buildApplicationStages(rawStatus?: string | null): ApplicationStage[] {
  const state = resolveApplicationState(rawStatus);

  const reviewStage = (): ApplicationStage => {
    if (state === "pending_review") {
      return {
        key: "administrative_review",
        label: "Administrative Review",
        status: "in_progress",
        detail: "Your application is awaiting administrative review.",
      };
    }
    if (state === "under_review") {
      return {
        key: "administrative_review",
        label: "Administrative Review",
        status: "in_progress",
        detail: "Our Admissions Team is evaluating your application.",
      };
    }
    if (state === "additional_information_required") {
      return {
        key: "administrative_review",
        label: "Administrative Review",
        status: "in_progress",
        detail: "Additional information or documentation has been requested.",
      };
    }
    if (state === "awaiting_payment") {
      return {
        key: "administrative_review",
        label: "Administrative Review",
        status: "completed",
        detail: "Review completed with conditional approval.",
      };
    }
    if (state === "approved") {
      return {
        key: "administrative_review",
        label: "Administrative Review",
        status: "completed",
        detail: "Review completed with approval.",
      };
    }
    return {
      key: "administrative_review",
      label: "Administrative Review",
      status: "completed",
      detail: "Review completed.",
    };
  };

  const decisionStage = (): ApplicationStage => {
    if (state === "pending_review" || state === "under_review") {
      return {
        key: "admission_decision",
        label: "Admission Decision",
        status: "pending",
        detail: "Pending completion of the administrative review.",
      };
    }
    if (state === "additional_information_required") {
      return {
        key: "admission_decision",
        label: "Admission Decision",
        status: "pending",
        detail: "Pending receipt of the requested information.",
      };
    }
    if (state === "awaiting_payment") {
      return {
        key: "admission_decision",
        label: "Admission Decision",
        status: "completed",
        detail: "Conditionally approved — awaiting the required payment.",
      };
    }
    if (state === "approved") {
      return {
        key: "admission_decision",
        label: "Admission Decision",
        status: "completed",
        detail: "Approved.",
      };
    }
    return {
      key: "admission_decision",
      label: "Admission Decision",
      status: "completed",
      detail: "Not approved.",
    };
  };

  const portalStage = (): ApplicationStage => {
    if (state === "approved") {
      return {
        key: "portal_activation",
        label: "Student Portal Activation",
        status: "completed",
        detail: "Your student portal is now available.",
      };
    }
    if (state === "awaiting_payment") {
      return {
        key: "portal_activation",
        label: "Student Portal Activation",
        status: "pending",
        detail: "Activated after the required payment is confirmed.",
      };
    }
    if (state === "rejected") {
      return {
        key: "portal_activation",
        label: "Student Portal Activation",
        status: "pending",
        detail: "Not available for this application.",
      };
    }
    return {
      key: "portal_activation",
      label: "Student Portal Activation",
      status: "pending",
      detail: "Unlocks after admission approval.",
    };
  };

  const registrationStage = (): ApplicationStage => {
    if (state === "approved") {
      return {
        key: "academic_registration",
        label: "Academic Registration",
        status: "in_progress",
        detail: "Continue with your academic registration in your portal.",
      };
    }
    if (state === "rejected") {
      return {
        key: "academic_registration",
        label: "Academic Registration",
        status: "pending",
        detail: "Not available for this application.",
      };
    }
    return {
      key: "academic_registration",
      label: "Academic Registration",
      status: "pending",
      detail: "Opens after your student portal is activated.",
    };
  };

  return [
    {
      key: "account_created",
      label: "Account Created",
      status: "completed",
      detail: "Your account has been created.",
    },
    {
      key: "application_submitted",
      label: "Application Submitted",
      status: "completed",
      detail: "Your application has been submitted.",
    },
    reviewStage(),
    decisionStage(),
    portalStage(),
    registrationStage(),
  ];
}
