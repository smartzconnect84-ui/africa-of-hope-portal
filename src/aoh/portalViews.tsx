import { Suspense, lazy, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Users,
  BookOpen,
  Boxes,
  Award,
  ShieldQuestion,
  ShieldCheck,
  Scale,
  LibraryBig,
  Megaphone,
  ClipboardCheck,
  NotebookPen,
  Banknote,
  Settings,
  Globe,
  UserCircle,
  FileQuestion,
  CalendarRange,
  CalendarDays,
  GraduationCap,
  Gavel,
  Newspaper,
  Smartphone,
  Mail,
  Bell,
  Activity,
  TrendingUp,
  HeartHandshake,
  Briefcase,
  Inbox,
  LifeBuoy,
  ReceiptText,
  FolderOpen,
  FileText,
  Lightbulb,
  MessageSquare,
  Headphones,
  Radio,
  Video,
  Layers3,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "./context/AppContext";
import { usePermissions, type PermissionsApi } from "./hooks/usePermission";
import type { PermissionKey } from "./lib/permissions";
import type { Role, User } from "./types";

const AdminDashboard = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.AdminDashboard })));
const ProgramBuilder = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.ProgramBuilder })));
const CohortCoordinator = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.CohortCoordinator })));
const TeacherDashboard = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.TeacherDashboard })));
const AttendanceSheet = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.AttendanceSheet })));
const GradeEvaluation = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.GradeEvaluation })));
const StudentPortal = lazy(() => import("./components/StudentFinancialViews").then((m) => ({ default: m.StudentPortal })));
const StudentAssignments = lazy(() => import("./components/StudentFinancialViews").then((m) => ({ default: m.StudentAssignments })));
const FeeRegister = lazy(() => import("./components/StudentFinancialViews").then((m) => ({ default: m.FeeRegister })));
const CertificateStudio = lazy(() => import("./components/CertificateVerification").then((m) => ({ default: m.CertificateStudio })));
const VerificationPortal = lazy(() => import("./components/CertificateVerification").then((m) => ({ default: m.VerificationPortal })));
const AdminOpportunities = lazy(() => import("./components/AdminOpportunities"));
const SelfPacedLearning = lazy(() => import("./components/SelfPacedLearning"));
const NotificationPreferences = lazy(() => import("./components/notifications/NotificationPreferences"));
const NotificationAdmin = lazy(() => import("./components/notifications/NotificationAdmin"));
const NotificationCenter = lazy(() => import("./components/notifications/NotificationCenter"));
const MyStudyMaterials = lazy(() => import("./components/MyStudyMaterials"));
const AdminSystemSettings = lazy(() => import("./components/AdminSystemSettings"));
const AdminWebsiteSettings = lazy(() => import("./components/AdminWebsiteSettings"));
const ProfilePage = lazy(() => import("./components/ProfilePage"));
const RolesPermissions = lazy(() => import("./components/RolesPermissions"));
const PeopleManagement = lazy(() => import("./components/PeopleManagement"));
const QuizBuilder = lazy(() => import("./components/quiz/QuizBuilder"));
const StudentQuizzes = lazy(() => import("./components/quiz/StudentQuizzes"));
const AcademicPlanning = lazy(() => import("./components/AcademicPlanning"));
const AnnouncementManager = lazy(() => import("./components/AnnouncementManager"));
const PromotionManager = lazy(() => import("./components/promotions/PromotionManager"));
const MessagingWorkspace = lazy(() => import("./components/messaging/MessagingWorkspace"));
const BlogManager = lazy(() => import("./components/portal/BlogManager"));
const SchoolPolicies = lazy(() => import("./components/policies/SchoolPolicies"));
const RecommendedTraining = lazy(() => import("./components/portal/RecommendedTraining"));
const StudentPayments = lazy(() => import("./components/portal/StudentPayments"));
const PaymentsReview = lazy(() => import("./components/portal/PaymentsReview"));
const EmailOutboxPanel = lazy(() => import("./components/portal/EmailOutboxPanel"));
const EngagementInbox = lazy(() => import("./components/portal/EngagementInbox"));
const OperationsHub = lazy(() => import("./components/OperationsHub"));
const CoursePlayer = lazy(() => import("./components/academic/CoursePlayer"));
const LessonBuilder = lazy(() => import("./components/lms/LessonBuilder"));
const StudentCalendar = lazy(() => import("./components/academic/StudentCalendar"));
const StudyPlanner = lazy(() => import("./components/academic/StudyPlanner"));
const AssignmentInbox = lazy(() => import("./components/academic/AssignmentInbox"));
const CompletionCertificates = lazy(() => import("./components/academic/CompletionCertificates"));
const TeacherInsights = lazy(() => import("./components/academic/TeacherInsights"));
const TransparencyLibrary = lazy(() => import("./components/public/TransparencyLibrary"));
const Helpdesk = lazy(() => import("./components/portal/Helpdesk"));
const GradeAppeals = lazy(() => import("./components/portal/GradeAppeals"));
const TermReportCards = lazy(() => import("./components/academic/TermReportCards"));
const GradeSheetSamples = lazy(() => import("./components/academic/GradeSheetSamples"));
const FinanceDocuments = lazy(() => import("./components/finance/FinanceDocuments"));
const BroadcastAdmin = lazy(() => import("./components/admin/BroadcastAdmin"));
const PortalGuide = lazy(() => import("./components/guide/PortalGuide"));
const CohortLearning = lazy(() => import("./components/academic/CohortLearning"));
const CohortTimetable = lazy(() => import("./components/academic/CohortTimetable"));
const VirtualClassroom = lazy(() => import("./components/classroom/VirtualClassroom"));
const ReferenceLetters = lazy(() => import("./components/portal/ReferenceLetters"));
const EntranceTest = lazy(() => import("./components/portal/EntranceTest"));
const EntranceTestAdmin = lazy(() => import("./components/admin/EntranceTestAdmin"));
const EntrancePrepPack = lazy(() => import("./components/public/EntrancePrepPack"));

/** Everything a view's `visible`/`render` function needs, computed once per render. */
export interface PortalViewContext extends PermissionsApi {
  currentUser: User | null;
}

export interface PortalView {
  key: string;
  /** Static label, or computed from context (used by "dashboard" per role). */
  label: string | ((ctx: PortalViewContext) => string);
  icon: LucideIcon;
  visible: (ctx: PortalViewContext) => boolean;
  render: (ctx: PortalViewContext) => ReactNode;
}

function HubTabs({ tabs, initial }: { tabs: { key: string; label: string }[]; initial?: string }) {
  const [active, setActive] = useState(initial ?? tabs[0]?.key);
  return (
    <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Section">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={active === t.key}
          onClick={() => setActive(t.key)}
          className={active === t.key ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}
        >
          {t.label}
        </button>
      ))}
      <span className="hidden" data-hub-active={active} />
    </div>
  );
}

function AptitudeControlHub({ ctx }: { ctx: PortalViewContext }) {
  const [tab, setTab] = useState<"control" | "test" | "prep">("control");
  if (ctx.role === "Student") {
    return (
      <div className="space-y-8">
        <section aria-label="My entrance result"><EntranceTest /></section>
        <section aria-label="Entrance preparation pack">
          <h2 className="mb-3 text-lg font-bold text-emerald-950">Entrance prep pack — how to get ready</h2>
          <EntrancePrepPack />
        </section>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Aptitude Control sections">
        {([ ["control", "Aptitude Test Control"], ["test", "Test Preview"], ["prep", "Test Samples"] ] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={tab === k ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}>{label}</button>
        ))}
      </div>
      {tab === "control" ? <EntranceTestAdmin /> : tab === "test" ? <EntranceTest /> : <EntrancePrepPack />}
    </div>
  );
}

function HelpdeskHub({ ctx }: { ctx: PortalViewContext }) {
  const [tab, setTab] = useState<"tickets" | "letters">("tickets");
  const canReview = !!ctx.currentUser && ctx.role !== "Student" && (ctx.can("helpdesk.manage") || ctx.can("students.manage"));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Student helpdesk sections">
        <button type="button" role="tab" aria-selected={tab === "tickets"} onClick={() => setTab("tickets")} className={tab === "tickets" ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}>Helpdesk tickets</button>
        <button type="button" role="tab" aria-selected={tab === "letters"} onClick={() => setTab("letters")} className={tab === "letters" ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}>Reference letters</button>
      </div>
      {tab === "tickets" ? <Helpdesk key={`${ctx.currentUser?.id}:${ctx.role}`} /> : <ReferenceLetters key={`ref-${ctx.currentUser?.id}`} canReview={canReview} />}
    </div>
  );
}

function BulletinHub({ ctx }: { ctx: PortalViewContext }) {
  const [tab, setTab] = useState<"board" | "reports">("board");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Bulletin Board sections">
        <button type="button" role="tab" aria-selected={tab === "board"} onClick={() => setTab("board")} className={tab === "board" ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}>Announcements</button>
        <button type="button" role="tab" aria-selected={tab === "reports"} onClick={() => setTab("reports")} className={tab === "reports" ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}>Transparency reports</button>
      </div>
      {tab === "board" ? <AnnouncementManager /> : <TransparencyLibrary key={ctx.currentUser?.id} management={ctx.can("cms.manage")} />}
    </div>
  );
}

function PeopleHub({ ctx }: { ctx: PortalViewContext }) {
  const [tab, setTab] = useState<"directory" | "roles">("directory");
  if (!ctx.isSuperAdmin) return <PeopleManagement />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Staff and Students sections">
        <button type="button" role="tab" aria-selected={tab === "directory"} onClick={() => setTab("directory")} className={tab === "directory" ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}>Directory</button>
        <button type="button" role="tab" aria-selected={tab === "roles"} onClick={() => setTab("roles")} className={tab === "roles" ? "h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white" : "h-10 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200"}>Roles &amp; Permissions</button>
      </div>
      {tab === "directory" ? <PeopleManagement /> : <RolesPermissions />}
    </div>
  );
}

function DashboardView({ role }: { role: Role | null }) {
  if (role === "Student") return <StudentPortal />;
  if (role === "Teacher-Instructor") return <TeacherDashboard />;
  if (role === "Admission Officer") return <PeopleManagement initialTab="applicants" />;
  if (role === "Customer Care Officer") return <Helpdesk key="dashboard-helpdesk" />;
  if (role === "Data Entry Officer") return <PeopleManagement />;
  if (role === "Public Relations Officer") return <AdminWebsiteSettings />;
  return <AdminDashboard />;
}

function AssignmentsView() {
  return <AssignmentInbox />;
}

function QuizzesView({ role }: { role: Role | null }) {
  return role === "Student" ? <StudentQuizzes /> : <QuizBuilder />;
}

const QUIZ_PERMISSIONS: PermissionKey[] = [
  "quizzes.manage",
  "quizzes.manage_all",
  "quizzes.take",
  "quizzes.view_results",
];

/**
 * Single registry driving both the sidebar (Navigation.tsx) and the portal
 * router (App.tsx). Order here is the sidebar order. Each item is gated by
 * `visible`; `Portal` falls back to "dashboard" once the current view is
 * no longer visible (role switch, permission revoked, etc.).
 */
export const PORTAL_VIEWS: PortalView[] = [
  {
    key: "dashboard",
    label: (ctx) =>
      ctx.role === "Student" ? "My Portal" : ctx.role === "Teacher-Instructor" ? "My Workspace" : "Dashboard",
    icon: LayoutDashboard,
    visible: () => true,
    render: (ctx) => <DashboardView role={ctx.role} />,
  },
  {
    key: "messages",
    label: "Messages",
    icon: MessageSquare,
    visible: (ctx) => ctx.isSignedIn,
    render: () => <MessagingWorkspace />,
  },
  {
    key: "people",
    label: "Staff & Students",
    icon: Users,
    visible: (ctx) => ctx.canAny("people.view", "students.manage", "staff.manage"),
    render: (ctx) => <PeopleHub ctx={ctx} />,
  },
  {
    key: "admissions-inbox",
    label: "Admissions & Support",
    icon: Inbox,
    visible: (ctx) => ctx.canAny("students.manage", "fees.manage"),
    render: () => <EngagementInbox />,
  },
  {
    key: "academic-planning",
    label: (ctx) => ctx.role === "Student" ? "My Course Plan" : ctx.role === "Teacher-Instructor" ? "Course Planning" : "Academic Approvals",
    icon: CalendarRange,
    visible: (ctx) => ctx.canAny("courses.enroll", "academic_plans.manage", "academic_plans.approve"),
    render: () => <AcademicPlanning />,
  },
  {
    key: "course-player",
    label: (ctx) => (ctx.role === "Student" ? "My Courses" : "Course Player"),
    icon: GraduationCap,
    visible: (ctx) => ctx.canAny("courses.enroll", "academic_plans.manage", "academic_plans.approve", "lessons.manage", "materials.manage", "materials.approve"),
    render: () => <CoursePlayer />,
  },
  {
    key: "lesson-builder",
    label: "Lesson Builder",
    icon: Layers3,
    visible: (ctx) => ctx.canAny("lessons.manage", "materials.manage", "academic_plans.manage", "academic_plans.approve", "materials.approve"),
    render: () => <LessonBuilder />,
  },
  {
    key: "helpdesk",
    label: "Student helpdesk",
    icon: LifeBuoy,
    visible: (ctx) => ctx.isSignedIn && (ctx.role === "Student" || ctx.can("helpdesk.manage")),
    render: (ctx) => <HelpdeskHub ctx={ctx} />,
  },
  {
    key: "grade-appeals",
    label: (ctx) => (ctx.role === "Student" ? "Grade appeals" : "Appeal & remark desk"),
    icon: Gavel,
    visible: (ctx) => ctx.isSignedIn && (ctx.role === "Student" || ctx.can("grades.review_appeals")),
    render: (ctx) => <GradeAppeals key={`${ctx.currentUser?.id}:${ctx.role}`} />,
  },
  {
    key: "entrance-control",
    label: (ctx) => (ctx.role === "Student" ? "My entrance result" : "Aptitude Control"),
    icon: ShieldCheck,
    visible: (ctx) => ctx.isSignedIn && (ctx.role === "Student" || ctx.canAny("students.manage", "quizzes.manage_all", "quizzes.view_results", "aptitude.manage")),
    render: (ctx) => <AptitudeControlHub ctx={ctx} />,
  },
  {
    key: "study-calendar",
    label: "Study Calendar",
    icon: CalendarDays,
    visible: (ctx) => ctx.isSignedIn,
    render: () => <StudentCalendar />,
  },
  {
    key: "study-plan",
    label: "My Study Plan",
    icon: CalendarRange,
    visible: (ctx) => ctx.role === "Student",
    render: () => <StudyPlanner />,
  },
  {
    key: "notifications",
    label: "Notifications",
    icon: Bell,
    visible: (ctx) => ctx.isSignedIn,
    render: () => <NotificationCenter />,
  },
  {
    key: "notification-settings",
    label: "Notification settings",
    icon: Mail,
    visible: () => true,
    render: () => <NotificationPreferences />,
  },
  {
    key: "notification-admin",
    label: "Notification centre",
    icon: Activity,
    visible: (ctx) => ctx.can("settings.manage"),
    render: () => <NotificationAdmin />,
  },
  {
    key: "self-paced",
    label: "Self-Paced Learning",
    icon: GraduationCap,
    visible: () => true,
    render: () => <SelfPacedLearning />,
  },
  {
    key: "study-materials",
    label: "Study Materials",
    icon: LibraryBig,
    visible: (ctx) => ctx.role === "Student",
    render: () => <MyStudyMaterials />,
  },
  {
    key: "quizzes",
    label: "Quizzes",
    icon: FileQuestion,
    visible: (ctx) => ctx.canAny(...QUIZ_PERMISSIONS),
    render: (ctx) => <QuizzesView role={ctx.role} />,
  },
  {
    key: "programs",
    label: "Program Builder",
    icon: BookOpen,
    visible: (ctx) => ctx.can("programs.manage"),
    render: () => <ProgramBuilder />,
  },
  {
    key: "cohorts",
    label: "Cohort Coordinator",
    icon: Boxes,
    visible: (ctx) => ctx.can("cohorts.manage"),
    render: () => <CohortCoordinator />,
  },
  {
    key: "attendance",
    label: "Attendance Sheet",
    icon: ClipboardCheck,
    visible: (ctx) => ctx.canAny("attendance.manage", "attendance.own"),
    render: () => <AttendanceSheet />,
  },
  {
    key: "insights",
    label: "Progress Insights",
    icon: TrendingUp,
    visible: (ctx) =>
      ctx.canAny("reports.manage", "grades.manage", "attendance.manage", "academic_plans.manage", "academic_plans.approve") ||
      ctx.role === "Teacher-Instructor" ||
      ctx.role === "School Admin" ||
      ctx.role === "Super Admin" ||
      ctx.role === "Director of Education" ||
      ctx.role === "Research Officer",
    render: () => <TeacherInsights />,
  },
  {
    key: "assignments",
    label: (ctx) => (ctx.role === "Student" ? "Assignments" : "Grade Evaluation"),
    icon: NotebookPen,
    visible: (ctx) => ctx.canAny("assignments.manage", "assignments.own") || ctx.role === "Student",
    render: (ctx) => (ctx.role === "Student" ? <AssignmentsView /> : <GradeEvaluation />),
  },
  {
    key: "cohort-learning",
    label: (ctx) => (ctx.role === "Student" ? "My Cohorts" : "Cohort Learning"),
    icon: GraduationCap,
    visible: (ctx) => ctx.role === "Student" || ctx.role === "Teacher-Instructor" || ctx.canAny("cohorts.manage", "academic_plans.manage", "academic_plans.approve"),
    render: (ctx) => <CohortLearning canManage={ctx.can("cohorts.manage")} />,
  },
  {
    key: "timetable",
    label: "Timetable",
    icon: CalendarDays,
    visible: (ctx) => ctx.role === "Student" || ctx.canAny("timetable.manage", "cohorts.manage", "attendance.manage", "attendance.own", "programs.manage", "academic_plans.manage"),
    render: () => <CohortTimetable />,
  },
  {
    key: "virtual-classroom",
    label: (ctx) => (ctx.role === "Student" ? "Virtual Classroom" : "Virtual Classroom"),
    icon: Video,
    visible: () => true,
    render: () => <VirtualClassroom />,
  },
  {
    key: "report-cards",
    label: (ctx) => (ctx.role === "Student" ? "My Report Card" : "Report Cards"),
    icon: Award,
    visible: (ctx) => ctx.canAny("assignments.manage", "assignments.own", "reports.manage", "grades.manage") || ctx.role === "Student",
    render: () => <TermReportCards />,
  },
  {
    key: "fees",
    label: (ctx) => (ctx.role === "Student" ? "Fees & Receipts" : "Finance Ledger"),
    icon: Banknote,
    visible: (ctx) => ctx.canAny("fees.view", "fees.manage") || ctx.role === "Student",
    render: () => <FeeRegister />,
  },
  {
    key: "payments",
    label: "Pay fees",
    icon: Smartphone,
    visible: (ctx) => ctx.can("payments.submit") && !ctx.can("payments.confirm"),
    render: () => <StudentPayments />,
  },
  {
    key: "payment-review",
    label: "Payment confirmations",
    icon: ReceiptText,
    visible: (ctx) => ctx.can("payments.confirm"),
    render: () => <PaymentsReview />,
  },
  {
    key: "certificates",
    label: (ctx) => (ctx.role === "Student" ? "My Certificates" : "Certificates"),
    icon: Award,
    visible: (ctx) => ctx.can("certificates.manage") || ctx.role === "Student",
    render: (ctx) => (ctx.role === "Student" ? <CompletionCertificates /> : <CertificateStudio />),
  },
  {
    key: "verification",
    label: "Verification Hub",
    icon: ShieldQuestion,
    visible: () => true,
    render: () => <VerificationPortal />,
  },
  {
    key: "announcements",
    label: "Bulletin Board",
    icon: Megaphone,
    visible: () => true,
    render: (ctx) => <BulletinHub ctx={ctx} />,
  },
  {
    key: "promotions",
    label: "Promotions & Pop-up Manager",
    icon: Megaphone,
    visible: (ctx) => ctx.canAny("cms.manage", "announcements.manage"),
    render: () => <PromotionManager />,
  },
  {
    key: "blog",
    label: "Blog",
    icon: Newspaper,
    visible: (ctx) => ctx.can("blog.manage"),
    render: () => <BlogManager />,
  },
  {
    key: "policies",
    label: "School Policies",
    icon: Scale,
    visible: () => true,
    render: () => <SchoolPolicies />,
  },
  {
    key: "training-library",
    label: "Training Library",
    icon: LibraryBig,
    visible: (ctx) => ctx.canAny("materials.manage", "materials.approve", "lessons.manage", "courses.enroll", "library.manage"),
    render: () => <RecommendedTraining />,
  },
  {
    key: "opportunities",
    label: "Vacancies & Businesses",
    icon: Briefcase,
    visible: (ctx) => ctx.canAny("cms.manage", "transparency.manage", "donations.manage"),
    render: () => <AdminOpportunities />,
  },
  {
    key: "website",
    label: "Website CMS",
    icon: Globe,
    visible: (ctx) => ctx.canAny("cms.manage", "blog.manage", "transparency.manage", "policies.manage", "impact.manage", "campus.manage", "donations.manage"),
    render: () => <AdminWebsiteSettings />,
  },
  {
    key: "settings",
    label: "System Settings",
    icon: Settings,
    visible: (ctx) => ctx.can("settings.manage"),
    render: () => <AdminSystemSettings />,
  },
  {
    key: "my-files",
    label: "My files",
    icon: FolderOpen,
    visible: () => true,
    render: () => <OperationsHub personalOnly />,
  },
  {
    key: "operations",
    label: "Operations Centre",
    icon: Activity,
    visible: (ctx) => ctx.canAny("settings.manage", "materials.approve", "operations.manage"),
    render: () => <OperationsHub />,
  },
  {
    key: "email-outbox",
    label: "Email delivery",
    icon: Mail,
    visible: (ctx) => ctx.canAny("settings.manage", "email.manage"),
    render: () => <EmailOutboxPanel />,
  },
  {
    key: "grade-templates",
    label: "Report & Grade Sheets",
    icon: NotebookPen,
    visible: (ctx) => ctx.role === "Student" || ctx.canAny("assignments.manage", "assignments.own", "reports.manage", "grades.manage"),
    render: () => <GradeSheetSamples />,
  },
  {
    key: "finance-documents",
    label: "Invoices & Receipts",
    icon: FileText,
    visible: (ctx) => ctx.canAny("fees.view", "fees.manage") || ctx.role === "Student",
    render: () => <FinanceDocuments />,
  },
  {
    key: "broadcasts",
    label: "Live Broadcasts",
    icon: Radio,
    visible: (ctx) => ctx.role === "Super Admin" || ctx.role === "School Admin" || ctx.can("settings.manage"),
    render: () => <BroadcastAdmin />,
  },
  {
    key: "guide",
    label: "Portal Guide",
    icon: Headphones,
    visible: () => true,
    render: () => <PortalGuide />,
  },
  {
    key: "profile",
    label: "My Profile",
    icon: UserCircle,
    visible: () => true,
    render: () => <ProfilePage />,
  },
];

export function usePortalViewContext(): PortalViewContext {
  const { currentUser } = useApp();
  const perms = usePermissions();
  return { ...perms, currentUser };
}

/**
 * Relevance order for the sidebar nav (most-used first, system last).
 * Dashboard stays first, My Profile stays last. `useVisiblePortalViews` sorts
 * the filtered views by this list so the drawer reads in workflow order:
 * administration (people, admissions, cohorts) → learning → money →
 * support/comms → system. Staff see their daily management tools first;
 * students only see the learning subset, already in journey order.
 */
const NAV_RELEVANCE_ORDER = [
  "dashboard",
  "messages",
  "people",
  "admissions-inbox",
  "cohorts",
  "programs",
  "attendance",
  "insights",
  "course-player",
  "academic-planning",
  "lesson-builder",
  "study-plan",
  "study-calendar",
  "assignments",
  "quizzes",
  "training-library",
  "entrance-control",
  "fees",
  "payments",
  "payment-review",
  "certificates",
  "verification",
  "announcements",
  "promotions",
  "helpdesk",
  "grade-appeals",
  "policies",
  "blog",
  "opportunities",
  "my-files",
  "operations",
  "website",
  "email-outbox",
  "settings",
  "profile",
];

export const NAV_RELEVANCE_RANK = new Map(NAV_RELEVANCE_ORDER.map((key, i) => [key, i]));

/** The sidebar/router list, filtered and ordered for the signed-in user. */
export function useVisiblePortalViews(): { ctx: PortalViewContext; views: PortalView[] } {
  const ctx = usePortalViewContext();
  const views = PORTAL_VIEWS.filter((v) => v.visible(ctx)).sort((a, b) => {
    const ra = NAV_RELEVANCE_RANK.get(a.key) ?? 999;
    const rb = NAV_RELEVANCE_RANK.get(b.key) ?? 999;
    return ra - rb;
  });
  return { ctx, views };
}

export function getPortalView(key: string): PortalView | undefined {
  return PORTAL_VIEWS.find((v) => v.key === key);
}

export function portalViewLabel(view: PortalView, ctx: PortalViewContext): string {
  return typeof view.label === "function" ? view.label(ctx) : view.label;
}

/**
 * Sidebar categories for the portal nav. Each group renders as an
 * expandable dropdown so every visible module is reachable in one tap.
 * Keys must cover every PORTAL_VIEWS key; unknown keys fall into "More".
 */
export const PORTAL_NAV_GROUPS: { id: string; label: string; keys: string[] }[] = [
  { id: "overview", label: "Overview", keys: ["dashboard", "messages", "notifications", "insights"] },
  {
    id: "administration",
    label: "Administration",
    keys: ["people", "admissions-inbox", "cohorts", "programs", "attendance", "entrance-control"],
  },
  {
    id: "learning",
    label: "Academics",
    keys: [
      "course-player",
      "academic-planning",
      "lesson-builder",
      "study-plan",
      "study-calendar",
      "cohort-learning",
      "self-paced",
      "study-materials",
      "assignments",
      "quizzes",
      "training-library",
      "timetable",
      "virtual-classroom",
      "report-cards",
      "grade-templates",
    ],
  },
  {
    id: "finance",
    label: "Finance & Records",
    keys: ["fees", "payments", "finance-documents", "payment-review", "certificates", "verification"],
  },
  {
    id: "community",
    label: "Support & Community",
    keys: ["announcements", "promotions", "helpdesk", "grade-appeals", "policies", "blog", "opportunities"],
  },
  {
    id: "system",
    label: "System & Resources",
    keys: ["my-files", "operations", "website", "email-outbox", "notification-admin", "broadcasts", "settings", "notification-settings", "guide", "profile"],
  },
];
