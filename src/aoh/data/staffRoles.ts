import type { Role } from "../types";

export interface StaffRoleGuide {
  role: Role;
  mission: string;
  modules: string[];
  accountsNote: string;
}

export const NEW_BACK_OFFICE_ROLES: StaffRoleGuide[] = [
  {
    role: "Director of Education",
    mission: "Owns academic standards: approves course plans and materials, reviews grade appeals, oversees programmes, cohorts and certificates.",
    modules: [
      "Dashboard",
      "Staff & Students",
      "Academic Approvals",
      "Program Builder",
      "Cohort Coordinator",
      "Grade Evaluation",
      "Appeal & remark desk",
      "Finance Ledger (view)",
      "Certificates",
      "Bulletin Board",
      "Blog",
      "Training Library",
      "Operations Centre",
    ],
    accountsNote: "Create via Staff & Students → Add staff. One email = one account.",
  },
  {
    role: "Public Relations Officer",
    mission: "Owns public image: website CMS, news/blog, announcements, transparency reports and vacancies pages.",
    modules: [
      "Dashboard (Website CMS)",
      "Bulletin Board",
      "Blog",
      "Website CMS",
      "Transparency reports",
      "Vacancies & Businesses",
      "Student helpdesk",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Give cms.manage + blog.manage only.",
  },
  {
    role: "Customer Care Officer",
    mission: "Front desk for enquiries: helpdesk tickets, admissions & support inbox, applicant follow-up and fee FAQs.",
    modules: [
      "Dashboard (Helpdesk)",
      "Staff & Students (applicants & students)",
      "Admissions & support forms",
      "Student helpdesk",
      "Finance Ledger (view)",
      "Bulletin Board",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Sees names/contacts and can approve applicants; cannot change roles.",
  },
  {
    role: "Data Entry Officer",
    mission: "Enters records accurately: applicants, students, attendance, cohorts and certificate details for review.",
    modules: [
      "Dashboard (Staff & Students)",
      "Staff & Students",
      "Admissions & support forms",
      "Cohort Coordinator",
      "Attendance Sheet",
      "Certificates",
      "Finance Ledger (view)",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Cannot manage staff accounts, the website or settings.",
  },
  {
    role: "Executive Assistant",
    mission: "Supports leadership: announcements, helpdesk triage, staff and student records, website updates, files and academy settings.",
    modules: [
      "Dashboard",
      "Staff & Students",
      "Admissions & support forms",
      "Student helpdesk",
      "Bulletin Board",
      "Website CMS",
      "System Settings",
      "My files",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Has staff, settings and website access; no fees or payment confirmation.",
  },
  {
    role: "Research Officer",
    mission: "Builds learning content: training library materials, programme research, quizzes insight and blog stories.",
    modules: [
      "Dashboard",
      "Staff & Students (view)",
      "Program Builder",
      "Training Library",
      "Quizzes",
      "Bulletin Board",
      "Blog",
      "Operations Centre",
    ],
    accountsNote: "Create via Staff & Students → Add staff. Can approve materials, cannot touch fees or staff accounts.",
  },
  {
    role: "Intern",
    mission: "Learns on the job under a supervisor: reads the staff and student directory, helps prepare training-library materials, and uses portal chat and AOH AI.",
    modules: [
      "Dashboard",
      "Staff & Students (view)",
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

/** Alias used by Roles & Permissions screen. Same list, shared with the team. */
const CORE_ROLE_GUIDE: StaffRoleGuide[] = [
  {
    role: "School Admin",
    mission: "Day-to-day academic and operational administration: people, admissions, cohorts, grade evaluation, finance review, certificates and website CMS.",
    modules: ["Dashboard", "Staff & Students", "Admissions & support inbox", "Cohort Coordinator", "Grade Evaluation", "Finance Ledger", "Certificates", "Website CMS", "System Settings"],
    accountsNote: "Create via Staff & Students → Add staff. Holds every operational permission, including staff accounts, finance and settings.",
  },
  {
    role: "Teacher-Instructor",
    mission: "Teaches cohorts: attendance, assignments, quizzes, grade evaluation, report cards and training materials.",
    modules: ["Dashboard", "Staff & Students (view)", "Attendance Sheet", "Grade Evaluation", "Quizzes", "Report cards", "Training Library", "Discussions", "Verification Hub"],
    accountsNote: "Create via Staff & Students → Add staff, then assign as cohort instructor.",
  },
  {
    role: "Registrar",
    mission: "Owns admissions, programmes, cohorts, certificates and verification; reviews grades and results.",
    modules: ["Staff & Students", "Admissions & support inbox", "Program Builder", "Cohort Coordinator", "Certificates", "Verification Hub", "Grade Evaluation", "Student helpdesk", "Email delivery"],
    accountsNote: "Create via Staff & Students → Add staff. Approve applicants before assigning cohorts.",
  },
  {
    role: "Admission Officer",
    mission: "Owns the admissions pipeline: new applications, applicant follow-up, intake status and enrolment readiness.",
    modules: ["Dashboard", "Staff & Students (applicants)", "Admissions & support inbox", "Aptitude Control", "Student helpdesk", "Bulletin Board", "Blog"],
    accountsNote: "Create via Staff & Students → Add staff. Also holds staff-account and blog access today: remove those switches if the officer should only handle admissions.",
  },
  {
    role: "Finance Officer",
    mission: "Fee collection and the finance ledger: records payments, confirms mobile-money receipts and reviews balances.",
    modules: ["Dashboard", "Finance Ledger", "Payment confirmations", "Vacancies & Businesses (donations)", "Certificates (view)"],
    accountsNote: "Create via Staff & Students → Add staff. Cannot change staff roles or system settings.",
  },
];

export const STAFF_ROLE_GUIDE = [...CORE_ROLE_GUIDE, ...NEW_BACK_OFFICE_ROLES].map((r) => ({
  role: r.role,
  duty: r.mission,
  modules: r.modules,
  accountsNote: r.accountsNote,
}));
