import type { Role } from "../types";

/**
 * The one shared description of what each staff role is for.
 *
 * The permission list is NOT written here. It is read from the permission
 * catalogue and the role matrix (see permissionLabelsFor in
 * lib/permissions.ts), so this text can never disagree with the switches on
 * the Roles & Permissions screen.
 */
export interface StaffRoleGuide {
  role: Role;
  /** One sentence: the job this role does. */
  mission: string;
  /** What the role cannot do. */
  limits: string;
  /** Portal screens the role opens. */
  modules: string[];
  /** How to create the account and what to check afterwards. */
  accountsNote: string;
}

export const NEW_BACK_OFFICE_ROLES: StaffRoleGuide[] = [
  {
    role: "Director of Education",
    mission: "Owns academic standards: approves course plans and materials, reviews grade appeals, and oversees programmes, cohorts, grades and certificates.",
    limits: "No fee recording or payment confirmation, no staff accounts, no website branding, no system settings.",
    modules: [
      "Dashboard",
      "Staff & Students",
      "Academic Approvals",
      "Program Builder",
      "Cohort Coordinator",
      "Grade Evaluation",
      "Appeal & remark desk",
      "Finance Ledger (view only)",
      "Certificates",
      "Verification Hub",
      "Bulletin Board",
      "Blog",
      "Training Library",
      "Operations Centre",
    ],
    accountsNote: "Create via Staff & Students → Add staff. One email = one account.",
  },
  {
    role: "Public Relations Officer",
    mission: "Owns the public image: website content, news and blog, announcements, transparency reports and donation campaigns.",
    limits: "No student records, no fees, no staff accounts, no system settings.",
    modules: [
      "Dashboard (Website CMS)",
      "Bulletin Board",
      "Blog",
      "Website CMS",
      "Transparency reports",
      "Donations & vacancies",
      "Student helpdesk",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Give the website, blog and announcement switches.",
  },
  {
    role: "Customer Care Officer",
    mission: "Front desk for enquiries: helpdesk tickets, applicant follow-up, fee questions and certificate checks.",
    limits: "No fee recording, no staff accounts, no website, no settings.",
    modules: [
      "Dashboard (Helpdesk)",
      "Staff & Students (applicants & students)",
      "Admissions & support forms",
      "Student helpdesk",
      "Finance Ledger (view only)",
      "Verification Hub",
      "Bulletin Board",
    ],
    accountsNote: "Create via Staff & Students → Add staff. The officer sees names and contacts and can approve applicants, but cannot change roles.",
  },
  {
    role: "Data Entry Officer",
    mission: "Enters records accurately: applicants, students, attendance, cohorts and certificate details for review.",
    limits: "No staff accounts, no fees or payment confirmation, no website, no settings.",
    modules: [
      "Dashboard (Staff & Students)",
      "Staff & Students",
      "Admissions & support forms",
      "Cohort Coordinator",
      "Attendance Sheet",
      "Report cards",
      "Certificates",
      "Finance Ledger (view only)",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Cannot manage staff accounts, the website or settings.",
  },
  {
    role: "Executive Assistant",
    mission: "Supports leadership: staff and student records, announcements, helpdesk triage, website updates, files and academy settings.",
    limits: "No fee recording, no payment confirmation, no grade evaluation, no certificates.",
    modules: [
      "Dashboard",
      "Staff & Students",
      "Admissions & support forms",
      "Student helpdesk",
      "Bulletin Board",
      "Website CMS",
      "System Settings",
      "Operations Centre",
      "My files",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Has staff, settings and website access; no fees or payment confirmation.",
  },
  {
    role: "Research Officer",
    mission: "Builds learning content: training library materials, programme research, quiz insight and blog stories.",
    limits: "No fees, no staff accounts, no certificates, no settings.",
    modules: [
      "Dashboard",
      "Staff & Students (view only)",
      "Program Builder",
      "Training Library",
      "Quizzes",
      "Grade Evaluation",
      "Bulletin Board",
      "Blog",
      "Operations Centre",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Can approve materials; cannot touch fees or staff accounts.",
  },
  {
    role: "Intern",
    mission: "Learns on the job under a supervisor: reads the staff and student directory, helps prepare training-library materials and uses portal chat and AOH AI.",
    limits: "No student approval, no fees, no staff accounts, no website, no settings.",
    modules: [
      "Dashboard",
      "Staff & Students (view only)",
      "Training Library",
      "Messages",
      "Bulletin Board",
      "My files",
      "AOH AI",
    ],
    accountsNote: "Create via Staff & Students → Add staff, role Intern. Starts read-only: no fees, no staff accounts, no website or settings.",
  },
];

export const NEW_ROLE_NAMES = NEW_BACK_OFFICE_ROLES.map((r) => r.role);

/** Alias used by the Roles & Permissions screen. Same list, shared with the team. */
const CORE_ROLE_GUIDE: StaffRoleGuide[] = [
  {
    role: "School Admin",
    mission: "Day-to-day academic and operational administration: people, admissions, cohorts, grade evaluation, finance review, certificates and website content.",
    limits: "Every operational permission is on. Only a Super Admin can change this role's switches.",
    modules: ["Dashboard", "Staff & Students", "Admissions & support inbox", "Cohort Coordinator", "Grade Evaluation", "Finance Ledger", "Certificates", "Website CMS", "System Settings"],
    accountsNote: "Create via Staff & Students → Add staff. Holds every operational permission, including staff accounts, finance and settings.",
  },
  {
    role: "Teacher-Instructor",
    mission: "Teaches assigned cohorts: attendance, assignments, quizzes, grades, report cards, timetables and training materials.",
    limits: "No fees, no staff accounts, no website, no settings. Sees only the cohorts assigned to the instructor.",
    modules: ["Dashboard", "Staff & Students (view only)", "Attendance Sheet", "Grade Evaluation", "Quizzes", "Report cards", "Training Library", "Discussions", "Verification Hub"],
    accountsNote: "Create via Staff & Students → Add staff, then assign the person as cohort instructor.",
  },
  {
    role: "Registrar",
    mission: "Owns admissions, programmes, cohorts, certificates and verification; also reviews plans, grades and report cards.",
    limits: "No fee recording, no staff accounts, no website branding, no system settings.",
    modules: ["Staff & Students", "Admissions & support inbox", "Program Builder", "Cohort Coordinator", "Certificates", "Verification Hub", "Grade Evaluation", "Report cards", "Student helpdesk", "Email delivery"],
    accountsNote: "Create via Staff & Students → Add staff. Approve applicants before assigning cohorts.",
  },
  {
    role: "Admission Officer",
    mission: "Owns the admissions pipeline: new applications, applicant follow-up, entrance tests and enrolment readiness.",
    limits: "No fees, no programmes, no cohorts, no website branding, no settings.",
    modules: ["Dashboard", "Staff & Students (applicants)", "Admissions & support inbox", "Aptitude Control", "Student helpdesk", "Bulletin Board", "Blog"],
    accountsNote: "Create via Staff & Students → Add staff. The role also adds staff accounts and writes blog posts today; turn those switches off if the officer should only handle admissions.",
  },
  {
    role: "Finance Officer",
    mission: "Fee collection and the finance ledger: records payments, confirms mobile-money receipts and reviews balances.",
    limits: "No student approval, no staff accounts, no website content, no settings. Cannot delete payment records.",
    modules: ["Dashboard", "Finance Ledger", "Payment confirmations", "Donations & vacancies", "Certificates (view only)"],
    accountsNote: "Create via Staff & Students → Add staff. Cannot change staff roles or system settings.",
  },
  {
    role: "Founder",
    mission: "Institutional founder: issues certificates directly, approves pending certificates on the CEO side and oversees leadership operations.",
    limits: "Cannot approve alone: a pending certificate also needs the Director of Education.",
    modules: ["Dashboard", "Certificates", "Verification Hub", "Staff & Students", "Program Builder", "Cohort Learning", "Grade Evaluation", "Finance Ledger", "Website CMS", "System Settings"],
    accountsNote: "Create via Staff & Students → Add staff. Only a Super Admin can create or change a Founder account.",
  },
  {
    role: "CEO",
    mission: "Chief executive: issues certificates directly and approves certificates issued by other staff on the CEO side.",
    limits: "Cannot approve alone: a pending certificate also needs the Director of Education.",
    modules: ["Dashboard", "Certificates", "Verification Hub", "Staff & Students", "Program Builder", "Cohort Learning", "Grade Evaluation", "Finance Ledger", "Website CMS", "System Settings"],
    accountsNote: "Create via Staff & Students → Add staff. Only a Super Admin can create or change a CEO account.",
  },
  {
    role: "Program Director",
    mission: "Leads programme delivery: approves academic plans and materials, manages cohorts, grades and certificate requests.",
    limits: "Certificates it issues need CEO-side and Director of Education approval. No staff accounts, fee recording or system settings.",
    modules: ["Dashboard", "Staff & Students", "Academic Approvals", "Program Builder", "Cohort Learning", "Grade Evaluation", "Appeal & remark desk", "Certificates", "Verification Hub", "Finance Ledger (view only)", "Bulletin Board", "Training Library", "Student helpdesk"],
    accountsNote: "Create via Staff & Students → Add staff. Certificates issued by this role wait for CEO-side and Director approval.",
  },
  {
    role: "Coordinator",
    mission: "Coordinates cohorts, schedules, attendance, student records and certificate requests.",
    limits: "Certificates it issues need CEO-side and Director of Education approval. No staff accounts, fee recording or system settings.",
    modules: ["Dashboard", "Staff & Students", "Cohort Learning", "Attendance Sheet", "Weekly modules", "Report cards", "Timetable", "Certificates", "Verification Hub", "Student helpdesk", "Bulletin Board", "Training Library"],
    accountsNote: "Create via Staff & Students → Add staff. Certificates issued by this role wait for CEO-side and Director approval.",
  },
];

export const STAFF_ROLE_GUIDE = [...CORE_ROLE_GUIDE, ...NEW_BACK_OFFICE_ROLES].map((r) => ({
  role: r.role,
  duty: r.mission,
  mission: r.mission,
  limits: r.limits,
  modules: r.modules,
  accountsNote: r.accountsNote,
}));

/** The shared guide for one role, or null when the role has no guide. */
export function staffRoleGuideFor(role: Role | string | null | undefined) {
  if (!role) return null;
  return STAFF_ROLE_GUIDE.find((g) => g.role === role) ?? null;
}
