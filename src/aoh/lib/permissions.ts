import type { Role } from "../types";

/**
 * Single source of truth for the permission catalogue, the fixed roles
 * and the default role -> permission matrix. The DEFAULT_ROLE_PERMISSIONS
 * block mirrors the live `role_permissions` rows (audited 2026-12-13), so the
 * frontend fallback matches what the database actually enforces before that
 * table loads (or if it cannot be read at all).
 *
 * Super Admin is never stored in role_permissions: has_permission() (and
 * hasPermission() below) always return true for an Active Super Admin.
 */

export const ROLES: Role[] = [
  "Super Admin",
  "School Admin",
  "Teacher-Instructor",
  "Registrar",
  "Admission Officer",
  "Finance Officer",
  "Public Relations Officer",
  "Data Entry Officer",
  "Executive Assistant",
  "Research Officer",
  "Customer Care Officer",
  "Director of Education",
  "Intern",
  "Student",
];

/** Roles that can be created as staff accounts (every role except Student). */
export const STAFF_ROLES: Role[] = [
  "Super Admin",
  "School Admin",
  "Teacher-Instructor",
  "Registrar",
  "Admission Officer",
  "Finance Officer",
  "Public Relations Officer",
  "Data Entry Officer",
  "Executive Assistant",
  "Research Officer",
  "Customer Care Officer",
  "Director of Education",
  "Intern",
];

export const PERMISSION_KEYS = [
  "people.view",
  "students.manage",
  "staff.manage",
  "programs.manage",
  "cohorts.manage",
  "courses.enroll",
  "academic_plans.manage",
  "academic_plans.approve",
  "lessons.manage",
  "materials.manage",
  "materials.approve",
  "attendance.manage",
  "attendance.own",
  "assignments.manage",
  "assignments.own",
  "grades.review_appeals",
  "quizzes.manage",
  "quizzes.manage_all",
  "quizzes.take",
  "quizzes.view_results",
  "fees.view",
  "fees.manage",
  "payments.submit",
  "payments.confirm",
  "certificates.manage",
  "announcements.manage",
  "helpdesk.manage",
  "cms.manage",
  "blog.manage",
  "aptitude.manage",
  "reports.manage",
  "timetable.manage",
  "transparency.manage",
  "policies.manage",
  "discussions.moderate",
  "email.manage",
  "chat.use",
  "operations.manage",
  "verification.manage",
  "grades.manage",
  "impact.manage",
  "campus.manage",
  "donations.manage",
  "library.manage",
  "settings.manage",
  "assistant.use",
  "assistant.admin_help",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export interface PermissionDef {
  key: PermissionKey;
  group: string;
  label: string;
  description: string;
  sort: number;
}

export const PERMISSIONS: PermissionDef[] = [
  { key: "people.view", group: "People", label: "View staff & student directory", description: "See the Staff & Students screen and every profile in it.", sort: 10 },
  { key: "students.manage", group: "People", label: "Manage students", description: "Approve applicants, suspend/reinstate students, assign programmes and cohorts.", sort: 20 },
  { key: "staff.manage", group: "People", label: "Manage staff", description: "Add staff accounts, change roles, suspend, reset passwords and delete people.", sort: 30 },
  { key: "programs.manage", group: "Academics", label: "Manage programmes", description: "Create and edit programmes and their modules.", sort: 40 },
  { key: "cohorts.manage", group: "Academics", label: "Manage cohorts", description: "Create and edit cohorts, assign teachers and students.", sort: 50 },
  { key: "courses.enroll", group: "Academics", label: "Plan own courses", description: "Check conflicts and submit course enrollment plans.", sort: 51 },
  { key: "academic_plans.manage", group: "Academics", label: "Create academic plans", description: "Create course plans, lessons and class timetables for assigned cohorts.", sort: 52 },
  { key: "academic_plans.approve", group: "Academics", label: "Approve academic plans", description: "Review student enrollments and teacher plans, lessons and schedules.", sort: 53 },
  { key: "lessons.manage", group: "Academics", label: "Manage lessons", description: "Create chapters, modules and topics for assigned courses.", sort: 54 },
  { key: "materials.manage", group: "Academics", label: "Manage training materials", description: "Submit files and educational resources for assigned courses.", sort: 55 },
  { key: "materials.approve", group: "Academics", label: "Approve training materials", description: "Review training resources before students can access them.", sort: 56 },
  { key: "attendance.manage", group: "Academics", label: "Manage all attendance", description: "Record and edit attendance for every cohort.", sort: 60 },
  { key: "attendance.own", group: "Academics", label: "Manage own cohort attendance", description: "Record and edit attendance for cohorts you teach.", sort: 70 },
  { key: "assignments.manage", group: "Academics", label: "Manage all assignments", description: "Create assignments and grade submissions for every cohort.", sort: 80 },
  { key: "assignments.own", group: "Academics", label: "Manage own cohort assignments", description: "Create assignments and grade submissions for cohorts you teach.", sort: 90 },
  { key: "grades.review_appeals", group: "Academics", label: "Review grade appeals", description: "Read student grade appeals and confirm or adjust the recorded score. Staff only.", sort: 95 },
  { key: "quizzes.manage", group: "Quizzes", label: "Manage quizzes", description: "Build, edit and publish quizzes for cohorts you teach or quizzes you created.", sort: 61 },
  { key: "quizzes.manage_all", group: "Quizzes", label: "Manage all quizzes", description: "Manage any quiz, regardless of who created it.", sort: 62 },
  { key: "quizzes.take", group: "Quizzes", label: "Take quizzes", description: "See and attempt published quizzes for your own cohorts/programmes.", sort: 60 },
  { key: "quizzes.view_results", group: "Quizzes", label: "View quiz results", description: "See attempts and scores for quizzes you can manage.", sort: 63 },
  { key: "fees.view", group: "Finance", label: "View fees", description: "See fee transactions and balances for students.", sort: 140 },
  { key: "fees.manage", group: "Finance", label: "Manage fees", description: "Record payments and edit fee transactions.", sort: 150 },
  { key: "payments.submit", group: "Finance", label: "Pay fees online", description: "Pay fees online and report own mobile money fee payments for confirmation.", sort: 151 },
  { key: "payments.confirm", group: "Finance", label: "Confirm mobile money payments", description: "Confirm or reject reported payments and issue receipts.", sort: 152 },
  { key: "certificates.manage", group: "Certificates", label: "Manage certificates", description: "Issue, edit and revoke certificates.", sort: 160 },
  { key: "announcements.manage", group: "Comms", label: "Post announcements", description: "Create and edit bulletin board announcements.", sort: 170 },
  { key: "helpdesk.manage", group: "Comms", label: "Manage student helpdesk", description: "Read all student tickets, reply, close and reopen them. Staff only.", sort: 175 },
  { key: "cms.manage", group: "Website", label: "Manage website content", description: "Edit the public website: homepage, login/register page, logo and footer.", sort: 180 },
  { key: "blog.manage", group: "Website", label: "Manage blog", description: "Write, schedule, publish and archive public blog posts.", sort: 185 },
  { key: "aptitude.manage", group: "Admissions", label: "Manage aptitude & entrances", description: "Run Aptitude Control: preparations, entrance results and setup.", sort: 186 },
  { key: "reports.manage", group: "Academics", label: "Manage report cards", description: "Generate term report cards with totals, grades and comments.", sort: 187 },
  { key: "timetable.manage", group: "Academics", label: "Manage timetables", description: "Build weekly class timetables with rooms, teachers and times.", sort: 188 },
  { key: "transparency.manage", group: "Website", label: "Manage transparency library", description: "Publish audits, reports and accountability documents.", sort: 189 },
  { key: "policies.manage", group: "Website", label: "Manage policies", description: "Edit school policies shown on the public site and portal.", sort: 190 },
  { key: "discussions.moderate", group: "Comms", label: "Moderate discussions", description: "Moderate class discussions and remove unsuitable posts.", sort: 191 },
  { key: "email.manage", group: "Comms", label: "Manage email delivery", description: "Review the email outbox and retry failed deliveries.", sort: 192 },
  { key: "chat.use", group: "Comms", label: "Use chat & messages", description: "Open the messages workspace and chat with staff and students.", sort: 193 },
  { key: "operations.manage", group: "Settings", label: "Manage operations files", description: "Access the Operations Centre files and system jobs.", sort: 193 },
  { key: "verification.manage", group: "Certificates", label: "Manage verification", description: "Run the Verification Hub and confirm certificate serials.", sort: 194 },
  { key: "grades.manage", group: "Academics", label: "Manage grade evaluation", description: "Run Grade Evaluation: quizzes, assignments, exams, report cards and publishing.", sort: 96 },
  { key: "impact.manage", group: "Website", label: "Manage impact stories", description: "Edit impact stats, student success stories and the public Impact page.", sort: 195 },
  { key: "campus.manage", group: "Website", label: "Manage campus life", description: "Edit campus news, events, jobs, aid, resources and fee plans.", sort: 196 },
  { key: "donations.manage", group: "Website", label: "Manage donations & vacancies", description: "Publish donation campaigns and manage vacancies/business offers.", sort: 197 },
  { key: "library.manage", group: "Academics", label: "Manage training library", description: "Curate the Training Library programmes, vacancies and business offers.", sort: 58 },
  { key: "settings.manage", group: "Settings", label: "Manage system settings", description: "Edit academy details, academic calendar and portal-wide settings.", sort: 190 },
  { key: "assistant.use", group: "AI assistant", label: "Use Hope Assistant", description: "Chat with AOH AI for general help and authorized school information.", sort: 90 },
  { key: "assistant.admin_help", group: "AI assistant", label: "Assistant admin help", description: "Get screen guidance and authorized aggregate statistics from AOH AI.", sort: 91 },
];

export const PERMISSION_GROUPS = Array.from(new Set(PERMISSIONS.map((p) => p.group)));

/**
 * Fallback matrix, mirrored from the live `role_permissions` table on
 * 2026-12-13. Super Admin is intentionally absent: it always has every
 * permission through hasPermission()/has_permission().
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<Exclude<Role, "Super Admin">, PermissionKey[]> = {
  "School Admin": [
    "academic_plans.approve",
    "academic_plans.manage",
    "announcements.manage",
    "aptitude.manage",
    "assistant.admin_help",
    "assistant.use",
    "attendance.manage",
    "blog.manage",
    "campus.manage",
    "certificates.manage",
    "chat.use",
    "cms.manage",
    "cohorts.manage",
    "discussions.moderate",
    "donations.manage",
    "email.manage",
    "fees.manage",
    "fees.view",
    "grades.manage",
    "grades.review_appeals",
    "helpdesk.manage",
    "impact.manage",
    "lessons.manage",
    "library.manage",
    "materials.approve",
    "materials.manage",
    "operations.manage",
    "payments.confirm",
    "people.view",
    "policies.manage",
    "programs.manage",
    "quizzes.manage",
    "quizzes.manage_all",
    "quizzes.view_results",
    "reports.manage",
    "settings.manage",
    "staff.manage",
    "students.manage",
    "timetable.manage",
    "transparency.manage",
    "verification.manage",
  ],
  "Teacher-Instructor": [
    "announcements.manage",
    "assignments.manage",
    "assignments.own",
    "assistant.admin_help",
    "assistant.use",
    "attendance.manage",
    "attendance.own",
    "chat.use",
    "courses.enroll",
    "discussions.moderate",
    "grades.manage",
    "grades.review_appeals",
    "lessons.manage",
    "library.manage",
    "materials.manage",
    "people.view",
    "quizzes.manage",
    "quizzes.manage_all",
    "quizzes.view_results",
    "reports.manage",
    "timetable.manage",
    "verification.manage",
  ],
  Registrar: [
    "academic_plans.approve",
    "announcements.manage",
    "aptitude.manage",
    "assistant.admin_help",
    "assistant.use",
    "certificates.manage",
    "chat.use",
    "cohorts.manage",
    "email.manage",
    "fees.view",
    "grades.manage",
    "helpdesk.manage",
    "library.manage",
    "materials.approve",
    "people.view",
    "programs.manage",
    "quizzes.view_results",
    "reports.manage",
    "students.manage",
    "verification.manage",
  ],
  "Admission Officer": [
    "aptitude.manage",
    "assistant.admin_help",
    "assistant.use",
    "blog.manage",
    "chat.use",
    "helpdesk.manage",
    "people.view",
    "staff.manage",
    "students.manage",
  ],
  "Finance Officer": [
    "announcements.manage",
    "assistant.admin_help",
    "assistant.use",
    "chat.use",
    "donations.manage",
    "fees.manage",
    "fees.view",
    "payments.confirm",
    "people.view",
  ],
  "Public Relations Officer": [
    "announcements.manage",
    "assistant.admin_help",
    "assistant.use",
    "blog.manage",
    "campus.manage",
    "chat.use",
    "cms.manage",
    "discussions.moderate",
    "donations.manage",
    "email.manage",
    "helpdesk.manage",
    "impact.manage",
    "library.manage",
    "people.view",
    "policies.manage",
    "transparency.manage",
  ],
  "Data Entry Officer": [
    "announcements.manage",
    "assistant.use",
    "attendance.manage",
    "certificates.manage",
    "chat.use",
    "cohorts.manage",
    "fees.view",
    "library.manage",
    "people.view",
    "reports.manage",
    "students.manage",
    "timetable.manage",
    "verification.manage",
  ],
  "Executive Assistant": [
    "announcements.manage",
    "assistant.admin_help",
    "assistant.use",
    "campus.manage",
    "chat.use",
    "cms.manage",
    "cohorts.manage",
    "donations.manage",
    "email.manage",
    "fees.view",
    "helpdesk.manage",
    "impact.manage",
    "operations.manage",
    "people.view",
    "programs.manage",
    "settings.manage",
    "staff.manage",
    "students.manage",
    "transparency.manage",
  ],
  "Research Officer": [
    "announcements.manage",
    "assistant.admin_help",
    "assistant.use",
    "blog.manage",
    "campus.manage",
    "chat.use",
    "grades.manage",
    "impact.manage",
    "library.manage",
    "materials.approve",
    "materials.manage",
    "people.view",
    "policies.manage",
    "programs.manage",
    "quizzes.view_results",
    "reports.manage",
    "transparency.manage",
  ],
  "Customer Care Officer": [
    "announcements.manage",
    "assistant.use",
    "chat.use",
    "discussions.moderate",
    "fees.view",
    "helpdesk.manage",
    "people.view",
    "students.manage",
    "verification.manage",
  ],
  "Director of Education": [
    "academic_plans.approve",
    "announcements.manage",
    "aptitude.manage",
    "assignments.manage",
    "assistant.admin_help",
    "assistant.use",
    "attendance.manage",
    "blog.manage",
    "campus.manage",
    "certificates.manage",
    "chat.use",
    "cohorts.manage",
    "donations.manage",
    "fees.view",
    "grades.manage",
    "grades.review_appeals",
    "helpdesk.manage",
    "impact.manage",
    "library.manage",
    "materials.approve",
    "people.view",
    "programs.manage",
    "quizzes.manage_all",
    "quizzes.view_results",
    "reports.manage",
    "students.manage",
    "timetable.manage",
    "verification.manage",
  ],
  /**
   * Supervised intern: read the directory, help with training materials and
   * use the portal chat/AI. No finance, staff, website or settings access.
   */
  Intern: [
    "assistant.admin_help",
    "assistant.use",
    "chat.use",
    "library.manage",
    "materials.manage",
    "people.view",
  ],
  Student: ["assistant.use", "chat.use", "courses.enroll", "payments.submit", "quizzes.take"],
};

/**
 * The permission labels a role really holds, read from the matrix itself.
 * The summary boxes use this so their text always matches the switches.
 * Pass `rolePermissions` (the live matrix) when it is loaded; otherwise the
 * defaults in this file are used.
 */
export function permissionLabelsFor(
  role: Role,
  rolePermissions?: Record<string, readonly string[] | undefined> | null,
): string[] {
  const keys: readonly string[] =
    role === "Super Admin"
      ? PERMISSION_KEYS
      : (rolePermissions?.[role] ?? DEFAULT_ROLE_PERMISSIONS[role as Exclude<Role, "Super Admin">] ?? []);
  return keys
    .map((key) => PERMISSIONS.find((p) => p.key === key)?.label ?? key)
    .sort((a, b) => a.localeCompare(b));
}

/** True when `role` has `key`, using Super Admin's implicit all-access rule. */
export function roleHasPermission(
  role: Role | undefined,
  key: PermissionKey,
  rolePermissions: Record<string, PermissionKey[]>,
): boolean {
  if (!role) return false;
  if (role === "Super Admin") return true;
  return (rolePermissions[role] ?? DEFAULT_ROLE_PERMISSIONS[role as Exclude<Role, "Super Admin">] ?? []).includes(
    key,
  );
}
