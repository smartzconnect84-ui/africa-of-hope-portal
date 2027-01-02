import { Suspense, lazy, useEffect, useState, type ReactNode } from "react";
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
import { trainingPlansApi } from "./lib/trainingPlans";
import { supabase } from "./integrations/supabase/client";
import type { Role, User } from "./types";

const AdminDashboard = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.AdminDashboard })));
const ProgramBuilder = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.ProgramBuilder })));
const CohortCoordinator = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.CohortCoordinator })));
const TeacherDashboard = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.TeacherDashboard })));
const AttendanceSheet = lazy(() => import("./components/AdminTeacherViews").then((m) => ({ default: m.AttendanceSheet })));
const StudentPortal = lazy(() => import("./components/StudentFinancialViews").then((m) => ({ default: m.StudentPortal })));
const ParentDashboard = lazy(() => import("./components/parent/ParentDashboard"));
const StudentAssignments = lazy(() => import("./components/StudentFinancialViews").then((m) => ({ default: m.StudentAssignments })));
const StudentFeesView = lazy(() => import("./components/finance/StudentFees"));
const AdminFinance = lazy(() => import("./components/finance/AdminFinance"));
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
const EmailOutboxPanel = lazy(() => import("./components/portal/EmailOutboxPanel"));
const EngagementInbox = lazy(() => import("./components/portal/EngagementInbox"));
const OperationsHub = lazy(() => import("./components/OperationsHub"));
const CoursePlayer = lazy(() => import("./components/academic/CoursePlayer"));
const LessonBuilder = lazy(() => import("./components/lms/LessonBuilder"));
const StudentCalendar = lazy(() => import("./components/academic/StudentCalendar"));
const StudyPlanner = lazy(() => import("./components/academic/StudyPlanner"));
const TrainingPlanPlanner = lazy(() => import("./components/training/TrainingPlanPlanner"));
const TrainingPlanAdmin = lazy(() => import("./components/training/TrainingPlanAdmin"));
const AssignmentInbox = lazy(() => import("./components/academic/AssignmentInbox"));
const CompletionCertificates = lazy(() => import("./components/academic/CompletionCertificates"));
const TeacherInsights = lazy(() => import("./components/academic/TeacherInsights"));
const AcademicCalendarAdmin = lazy(() => import("./components/academic/AcademicCalendarAdmin"));
const AcademicReporting = lazy(() => import("./components/academic/AcademicReporting"));
const TransparencyLibrary = lazy(() => import("./components/public/TransparencyLibrary"));
const InstitutionalProfileManager = lazy(() => import("./components/institutional/InstitutionalProfileManager"));
const Helpdesk = lazy(() => import("./components/portal/Helpdesk"));
const GradeAppeals = lazy(() => import("./components/portal/GradeAppeals"));
const GradeManagement = lazy(() => import("./components/academic/GradeManagement"));
const AdminReportCards = lazy(() => import("./components/academic/AdminReportCards"));
const StudentReportCards = lazy(() => import("./components/academic/StudentReportCards"));
const GradeSheetSamples = lazy(() => import("./components/academic/GradeSheetSamples"));
const FinanceDocuments = lazy(() => import("./components/finance/FinanceDocuments"));
const BroadcastAdmin = lazy(() => import("./components/admin/BroadcastAdmin"));
const PortalGuide = lazy(() => import("./components/guide/PortalGuide"));
const CohortLearning = lazy(() => import("./components/academic/CohortLearning"));
const CohortManagementCentre = lazy(() => import("./components/academic/CohortManagementCentre"));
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
  /** False for old routes kept for alerts and quick links; they do not appear in the sidebar. */
  sidebar?: boolean;
}

function HubTabs({ tabs, initial }: { tabs: { key: string; label: string }[]; initial?: string }) {
  const [active, setActive] = useState(initial ?? tabs[0]?.key);
  return (
    <div className="aoh-hub-tabs mb-5 flex flex-wrap gap-1.5 sm:gap-2" role="tablist" aria-label="Section">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={active === t.key}
          onClick={() => setActive(t.key)}
          className={active === t.key ? "min-h-9 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white sm:px-4 sm:text-sm" : "min-h-9 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 sm:px-4 sm:text-sm"}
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
      <div className="aoh-hub-tabs flex flex-wrap gap-1.5 sm:gap-2" role="tablist" aria-label="Aptitude Control sections">
        {([ ["control", "Aptitude Test Control"], ["test", "Test Preview"], ["prep", "Test Samples"] ] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={tab === k ? "min-h-9 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white sm:px-4 sm:text-sm" : "min-h-9 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 sm:px-4 sm:text-sm"}>{label}</button>
        ))}
      </div>
      {tab === "control" ? <EntranceTestAdmin /> : tab === "test" ? <EntranceTest /> : <EntrancePrepPack />}
    </div>
  );
}

type HubTabDef = { key: string; label: string };

function HubTabBar({ tabs, active, onChange, label }: { tabs: HubTabDef[]; active: string; onChange: (key: string) => void; label: string }) {
  if (tabs.length <= 1) return null;
  return (
    <div className="aoh-hub-tabs mb-5 flex flex-wrap gap-1.5 sm:gap-2" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={active === t.key}
          onClick={() => onChange(t.key)}
          className={active === t.key ? "min-h-9 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold leading-tight text-white sm:px-4 sm:text-sm" : "min-h-9 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold leading-tight text-slate-700 hover:bg-slate-200 sm:px-4 sm:text-sm"}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function useHubTab(initial?: string) {
  const [tab, setTab] = useState(initial ?? "");
  useEffect(() => { setTab(initial ?? ""); }, [initial]);
  return [tab, setTab] as const;
}

function HelpdeskHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const canTickets = ctx.role === "Student" || ctx.can("helpdesk.manage");
  const canReview = !!ctx.currentUser && ctx.role !== "Student" && (ctx.can("helpdesk.manage") || ctx.can("students.manage"));
  const tabs: HubTabDef[] = [];
  if (canTickets) tabs.push({ key: "tickets", label: ctx.role === "Student" ? "Student helpdesk" : "Helpdesk tickets" });
  if (canTickets || canReview) tabs.push({ key: "letters", label: "Reference letters" });
  tabs.push({ key: "policies", label: "School policies" });
  tabs.push({ key: "guide", label: "Portal guide" });
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Help and support sections" />
      {active === "tickets" && <Helpdesk key={`${ctx.currentUser?.id}:${ctx.role}`} />}
      {active === "letters" && <ReferenceLetters key={`ref-${ctx.currentUser?.id}`} canReview={canReview} />}
      {active === "policies" && <SchoolPolicies />}
      {active === "guide" && <PortalGuide />}
    </div>
  );
}

function BulletinHub({ ctx }: { ctx: PortalViewContext }) {
  const tabs: HubTabDef[] = [{ key: "board", label: "Announcements" }];
  if (ctx.role !== "Student") tabs.push({ key: "reports", label: "Transparency reports" });
  const [tab, setTab] = useHubTab();
  const active = tabs.some((t) => t.key === tab) ? tab : "board";
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Bulletin board sections" />
      {active === "board" && <AnnouncementManager />}
      {active === "reports" && <TransparencyLibrary key={ctx.currentUser?.id} management={ctx.can("cms.manage")} />}
    </div>
  );
}

function PeopleHub({ ctx }: { ctx: PortalViewContext }) {
  const [tab, setTab] = useState<"directory" | "roles">("directory");
  if (!ctx.isSuperAdmin) return <PeopleManagement />;
  return (
    <div className="space-y-5">
      <div className="aoh-hub-tabs flex flex-wrap gap-1.5 sm:gap-2" role="tablist" aria-label="Staff and Students sections">
        <button type="button" role="tab" aria-selected={tab === "directory"} onClick={() => setTab("directory")} className={tab === "directory" ? "min-h-9 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white sm:px-4 sm:text-sm" : "min-h-9 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 sm:px-4 sm:text-sm"}>Directory</button>
        <button type="button" role="tab" aria-selected={tab === "roles"} onClick={() => setTab("roles")} className={tab === "roles" ? "min-h-9 rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white sm:px-4 sm:text-sm" : "min-h-9 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 sm:px-4 sm:text-sm"}>Roles &amp; Permissions</button>
      </div>
      {tab === "directory" ? <PeopleManagement /> : <RolesPermissions />}
    </div>
  );
}

function DashboardView({ role }: { role: Role | null }) {
  if (role === "Student") return <StudentPortal />;
  if (role === "Parent/Guardian") return <ParentDashboard />;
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

function useStudentPlanGate(enabled: boolean, userId: string | undefined, refreshKey: string) {
  const [gate, setGate] = useState<"loading" | "ok" | "blocked">(enabled ? "loading" : "ok");
  useEffect(() => {
    if (!enabled || !userId) { setGate("ok"); return; }
    let mounted = true;
    const check = () => {
      trainingPlansApi.myPlans(userId)
        .then((rows) => {
          if (mounted) setGate(rows.some((plan) => plan.status === "approved") ? "ok" : "blocked");
        })
        .catch(() => { if (mounted) setGate("blocked"); });
    };
    check();
    const onFocus = () => { if (document.visibilityState === "visible") check(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const channel = supabase
      .channel(`student-plan-gate-${userId}-${Date.now()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "training_plans", filter: `student_id=eq.${userId}` },
        () => check(),
      )
      .subscribe();
    return () => {
      mounted = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [enabled, userId, refreshKey]);
  return gate;
}

function PlanApprovalGate({ gate, onOpenPlan }: { gate: "loading" | "ok" | "blocked"; onOpenPlan: () => void }) {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-amber-900/15 bg-amber-50 p-6 text-center">
      {gate === "loading" ? (
        <p className="text-sm font-semibold text-amber-900">Checking your training plan status…</p>
      ) : (
        <>
          <CalendarRange className="mx-auto h-8 w-8 text-amber-700" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-emerald-950">Training plan approval required</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Submit your study plan in My Training Plan. An administrator must approve it before you can enrol or start any course, study material or self-paced learning.
          </p>
          <button
            type="button"
            onClick={onOpenPlan}
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Go to My Training Plan
          </button>
        </>
      )}
    </div>
  );
}

/** Learning hub: courses, plans, builder, materials, self-paced study and library. */
function LearningHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const isStudent = ctx.role === "Student";
  const tabs: HubTabDef[] = [];
  if (ctx.canAny("courses.enroll", "academic_plans.manage", "academic_plans.approve", "lessons.manage", "materials.manage", "materials.approve")) {
    tabs.push({ key: "courses", label: isStudent ? "My Courses" : "Course Player" });
  }
  if (ctx.canAny("courses.enroll", "academic_plans.manage", "academic_plans.approve")) {
    tabs.push({ key: "plan", label: isStudent ? "My Training Plan" : ctx.role === "Teacher-Instructor" ? "Course Planning" : "Academic Approvals" });
  }
  if (ctx.canAny("lessons.manage", "materials.manage", "academic_plans.manage", "academic_plans.approve", "materials.approve")) {
    tabs.push({ key: "builder", label: "Lesson Builder" });
  }
  if (isStudent) tabs.push({ key: "materials", label: "Study Materials" });
  if (ctx.isSignedIn) tabs.push({ key: "self-paced", label: "Self-Paced Learning" });
  if (ctx.canAny("materials.manage", "materials.approve", "lessons.manage", "courses.enroll", "library.manage")) {
    tabs.push({ key: "library", label: "Training Library" });
  }
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  const planGate = useStudentPlanGate(isStudent, ctx.currentUser?.id, active);
  const learningLocked = isStudent && active !== "plan" && active !== "builder" && planGate !== "ok";
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Learning sections" />
      {learningLocked ? (
        <PlanApprovalGate
          gate={planGate}
          onOpenPlan={() => { setTab("plan"); window.dispatchEvent(new CustomEvent("aoh-open-view", { detail: "training-plans" })); }}
        />
      ) : (
        <Suspense fallback={<div className="grid min-h-[30vh] place-items-center" role="status" aria-label="Loading"><span className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" /></div>}>
          {active === "courses" && <CoursePlayer />}
          {active === "plan" && (isStudent ? <TrainingPlanPlanner /> : <AcademicPlanning />)}
          {active === "builder" && <LessonBuilder />}
          {active === "materials" && <MyStudyMaterials />}
          {active === "self-paced" && <SelfPacedLearning />}
          {active === "library" && <RecommendedTraining />}
        </Suspense>
      )}
    </div>
  );
}

/** Assessments hub: assignments, quizzes, report cards, appeals and grade sheets. */
function AssessmentsHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const isStudent = ctx.role === "Student";
  const isGradeAdmin = ctx.canAny("grades.configure", "grades.approve", "grades.issue");
  const canSignCards = ctx.canAny("grades.sign_cohort_sponsor", "grades.sign_registrar", "grades.sign_doe_ceo")
    || (!!ctx.role && ["School Admin", "Program Director", "Coordinator", "Registrar", "Director of Education", "CEO", "Founder"].includes(ctx.role));
  const isReportCardStaff = isGradeAdmin || canSignCards;
  const canStaffGrades = ctx.canAny("assignments.manage", "assignments.own", "reports.manage", "grades.manage", "grades.configure", "grades.approve", "grades.issue");
  const tabs: HubTabDef[] = [];
  if (isStudent || canStaffGrades) {
    tabs.push({ key: "assignments", label: isStudent ? "Assignments" : "Grade Management" });
  }
  if (!isStudent && ctx.canAny("assignments.manage", "assignments.own")) {
    tabs.push({ key: "assignment-inbox", label: "Assignments & Marking" });
  }
  if (ctx.canAny(...QUIZ_PERMISSIONS)) tabs.push({ key: "quizzes", label: "Quizzes" });
  if (isStudent || canStaffGrades || canSignCards) {
    tabs.push({
      key: "reports",
      label: isStudent ? "My Grades & Report Cards" : isGradeAdmin ? "Academic Results & Report Cards" : canSignCards ? "Report Cards & Signatures" : "Report Cards",
    });
  }
  if (isStudent || ctx.can("grades.review_appeals")) {
    tabs.push({ key: "appeals", label: isStudent ? "Grade Appeals" : "Appeal & Remark Desk" });
  }
  if (ctx.canAny("assignments.manage", "reports.manage", "grades.manage")) {
    tabs.push({ key: "sheets", label: "Templates (legacy)" });
  }
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  const planGate = useStudentPlanGate(isStudent, ctx.currentUser?.id, active);
  const assessmentLocked = isStudent && (active === "assignments" || active === "quizzes") && planGate !== "ok";
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Assessment and results sections" />
      {assessmentLocked ? (
        <PlanApprovalGate
          gate={planGate}
          onOpenPlan={() => window.dispatchEvent(new CustomEvent("aoh-open-view", { detail: "training-plans" }))}
        />
      ) : (
        <Suspense fallback={<div className="grid min-h-[30vh] place-items-center" role="status" aria-label="Loading"><span className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" /></div>}>
          {active === "assignments" && (isStudent ? <AssignmentInbox /> : <GradeManagement />)}
          {active === "assignment-inbox" && <AssignmentInbox />}
          {active === "quizzes" && (isStudent ? <StudentQuizzes /> : <QuizBuilder />)}
          {active === "reports" && (
            isStudent ? <StudentReportCards /> : isReportCardStaff ? <AdminReportCards /> : <GradeManagement initialTab="records" />
          )}
          {active === "appeals" && <GradeAppeals key={`${ctx.currentUser?.id}:${ctx.role}`} />}
          {active === "sheets" && <GradeSheetSamples />}
        </Suspense>
      )}
    </div>
  );
}

/** Classes hub: cohorts, timetable, calendar, study plan and virtual classroom. */
function ClassesHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const isStudent = ctx.role === "Student";
  const tabs: HubTabDef[] = [];
  if (isStudent || ctx.role === "Teacher-Instructor" || ctx.canAny("cohorts.manage", "academic_plans.manage", "academic_plans.approve")) {
    tabs.push({ key: "cohorts", label: isStudent ? "My Cohorts" : "Cohort Learning" });
  }
  if (isStudent || ctx.canAny("timetable.manage", "cohorts.manage", "attendance.manage", "attendance.own", "programs.manage", "academic_plans.manage")) {
    tabs.push({ key: "timetable", label: "Timetable" });
  }
  if (ctx.isSignedIn) tabs.push({ key: "calendar", label: "Study Calendar" });
  if (isStudent) tabs.push({ key: "plan", label: "My Training Plan" });
  if (ctx.isSignedIn) tabs.push({ key: "classroom", label: "Virtual Classroom" });
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  const planGate = useStudentPlanGate(isStudent, ctx.currentUser?.id, active);
  const classLocked = isStudent && active !== "plan" && planGate !== "ok";
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Class and schedule sections" />
      {classLocked ? (
        <PlanApprovalGate
          gate={planGate}
          onOpenPlan={() => { setTab("plan"); window.dispatchEvent(new CustomEvent("aoh-open-view", { detail: "training-plans" })); }}
        />
      ) : (
        <Suspense fallback={<div className="grid min-h-[30vh] place-items-center" role="status" aria-label="Loading"><span className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" /></div>}>
          {active === "cohorts" && <CohortLearning canManage={ctx.can("cohorts.manage")} />}
          {active === "timetable" && <CohortTimetable />}
          {active === "calendar" && <StudentCalendar />}
          {active === "plan" && <StudyPlanner />}
          {active === "classroom" && <VirtualClassroom />}
        </Suspense>
      )}
    </div>
  );
}

/** Finance hub: student fees, consolidated register, payments, setup, reports, audit and documents. */
function FinanceHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const { state } = useApp();
  const isStudent = ctx.role === "Student";
  const liveRolePermissions = ctx.role ? state.rolePermissions[ctx.role] : undefined;
  const canConfirmPayments = ctx.role === "Super Admin" || (liveRolePermissions ?? []).includes("payments.confirm");
  const tabs: HubTabDef[] = [];
  if (isStudent) {
    tabs.push({ key: "ledger", label: "My Fees & Contributions" });
    tabs.push({ key: "documents", label: "Invoices & Receipts" });
  } else {
    if (ctx.canAny("fees.view", "fees.manage")) {
      tabs.push({ key: "register", label: "Financial Register" });
    }
    if (canConfirmPayments) {
      tabs.push({ key: "payments", label: "Payments Review" });
    }
    if (ctx.can("fees.manage")) {
      tabs.push({ key: "setup", label: "Fee Setup" });
    }
    if (ctx.canAny("fees.view", "fees.manage")) {
      tabs.push({ key: "reports", label: "Reports & Exports" });
      tabs.push({ key: "audit", label: "Audit History" });
      tabs.push({ key: "documents", label: "Invoices & Receipts" });
    }
  }
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Finance sections" />
      {isStudent && active === "ledger" && <StudentFeesView />}
      {isStudent && active === "documents" && <FinanceDocuments />}
      {!isStudent && active === "register" && <AdminFinance section="register" />}
      {!isStudent && active === "payments" && <AdminFinance section="payments" />}
      {!isStudent && active === "setup" && <AdminFinance section="setup" />}
      {!isStudent && active === "reports" && <AdminFinance section="reports" />}
      {!isStudent && active === "audit" && <AdminFinance section="audit" />}
      {!isStudent && active === "documents" && <FinanceDocuments />}
    </div>
  );
}

/** Certificates hub: student awards and staff certificate / verification tools. */
function CertificatesHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const isStudent = ctx.role === "Student";
  const tabs: HubTabDef[] = [];
  if (isStudent || ctx.can("certificates.manage")) tabs.push({ key: "certificates", label: isStudent ? "My Certificates" : "Certificates" });
  if (ctx.canAny("certificates.manage", "verification.manage")) tabs.push({ key: "verification", label: "Verification Hub" });
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Certificate sections" />
      {active === "certificates" && (isStudent ? <CompletionCertificates /> : <CertificateStudio />)}
      {active === "verification" && <VerificationPortal />}
    </div>
  );
}

/** Notifications hub: inbox, personal settings and admin tools. */
function NotificationsHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const tabs: HubTabDef[] = [
    { key: "inbox", label: "Notifications" },
    { key: "settings", label: "Notification Settings" },
  ];
  if (ctx.can("settings.manage")) tabs.push({ key: "admin", label: "Notification Centre" });
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Notification sections" />
      {active === "inbox" && <NotificationCenter />}
      {active === "settings" && <NotificationPreferences />}
      {active === "admin" && <NotificationAdmin />}
    </div>
  );
}

/** Website hub: CMS, promotions, blog and public opportunity boards. */
function WebsiteHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const tabs: HubTabDef[] = [];
  if (ctx.can("cms.manage")) tabs.push({ key: "website", label: "Website CMS" });
  if (ctx.canAny("cms.manage", "announcements.manage")) tabs.push({ key: "promotions", label: "Promotions & Pop-ups" });
  if (ctx.can("blog.manage")) tabs.push({ key: "blog", label: "Blog" });
  if (ctx.canAny("cms.manage", "transparency.manage", "donations.manage")) tabs.push({ key: "opportunities", label: "Vacancies & Businesses" });
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Website sections" />
      {active === "website" && <AdminWebsiteSettings />}
      {active === "promotions" && <PromotionManager />}
      {active === "blog" && <BlogManager />}
      {active === "opportunities" && <AdminOpportunities />}
    </div>
  );
}

/** Academic setup hub: programmes, cohorts and attendance. */
function AcademicSetupHub({ ctx, initial }: { ctx: PortalViewContext; initial?: string }) {
  const tabs: HubTabDef[] = [];
  if (ctx.can("programs.manage")) tabs.push({ key: "programs", label: "Program Builder" });
  if (ctx.can("cohorts.manage")) tabs.push({ key: "cohorts", label: "Cohort Coordinator" });
  if (ctx.canAny("attendance.manage", "attendance.own")) tabs.push({ key: "attendance", label: "Attendance Sheet" });
  if (ctx.canAny("programs.manage", "cohorts.manage", "academic_plans.manage", "settings.manage")) tabs.push({ key: "calendar", label: "Academic Calendar" });
  const [tab, setTab] = useHubTab(initial);
  const active = tabs.some((t) => t.key === tab) ? tab : (tabs[0]?.key ?? "");
  return (
    <div>
      <HubTabBar tabs={tabs} active={active} onChange={setTab} label="Academic setup sections" />
      {active === "programs" && <ProgramBuilder />}
      {active === "cohorts" && <CohortCoordinator />}
      {active === "attendance" && <AttendanceSheet />}
      {active === "calendar" && <AcademicCalendarAdmin />}
    </div>
  );
}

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
      ctx.role === "Student" ? "My Portal" : ctx.role === "Parent/Guardian" ? "My Children" : ctx.role === "Teacher-Instructor" ? "My Workspace" : "Dashboard",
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
    label: "Admissions Inbox",
    icon: Inbox,
    visible: (ctx) => ctx.canAny("students.manage", "fees.manage"),
    render: () => <EngagementInbox />,
  },
  {
    key: "academic-planning",
    label: (ctx) => ctx.role === "Student" ? "My Training Plan" : ctx.role === "Teacher-Instructor" ? "Course Planning" : "Academic Approvals",
    icon: CalendarRange,
    visible: (ctx) => ctx.canAny("courses.enroll", "academic_plans.manage", "academic_plans.approve"),
    sidebar: false,
    render: (ctx) => <LearningHub ctx={ctx} initial="plan" />,
  },
  {
    key: "training-plans",
    label: (ctx) => (ctx.role === "Student" ? "My Training Plan" : "Training Plan Management"),
    icon: CalendarRange,
    visible: (ctx) =>
      ctx.isSignedIn &&
      (ctx.role === "Student" ||
        ctx.canAny("academic_plans.approve", "academic_plans.manage", "timetable.manage", "cohorts.manage", "attendance.manage", "students.manage")),
    render: (ctx) =>
      ctx.role === "Student" ? (
        <TrainingPlanPlanner />
      ) : (
        <TrainingPlanAdmin
          readOnly={!ctx.can("academic_plans.approve")}
          canManageSites={ctx.canAny("academic_plans.approve", "cohorts.manage", "academic_plans.manage")}
        />
      ),
  },
  {
    key: "course-player",
    label: (ctx) => (ctx.role === "Student" ? "My Learning" : "Learning & Courses"),
    icon: GraduationCap,
    visible: (ctx) => ctx.canAny("courses.enroll", "academic_plans.manage", "academic_plans.approve", "lessons.manage", "materials.manage", "materials.approve"),
    render: (ctx) => <LearningHub ctx={ctx} />,
  },
  {
    key: "lesson-builder",
    label: "Lesson Builder",
    icon: Layers3,
    visible: (ctx) => ctx.canAny("lessons.manage", "materials.manage", "academic_plans.manage", "academic_plans.approve", "materials.approve"),
    sidebar: false,
    render: (ctx) => <LearningHub ctx={ctx} initial="builder" />,
  },
  {
    key: "helpdesk",
    label: "Help & Support",
    icon: LifeBuoy,
    visible: (ctx) => ctx.isSignedIn,
    render: (ctx) => <HelpdeskHub ctx={ctx} />,
  },
  {
    key: "grade-appeals",
    label: (ctx) => (ctx.role === "Student" ? "Grade appeals" : "Appeal & remark desk"),
    icon: Gavel,
    visible: (ctx) => ctx.isSignedIn && (ctx.role === "Student" || ctx.can("grades.review_appeals")),
    sidebar: false,
    render: (ctx) => <AssessmentsHub ctx={ctx} initial="appeals" />,
  },
  {
    key: "entrance-control",
    label: "Aptitude Control",
    icon: ShieldCheck,
    visible: (ctx) => ctx.isSignedIn && ctx.canAny("students.manage", "quizzes.manage_all", "quizzes.view_results", "aptitude.manage"),
    render: (ctx) => <AptitudeControlHub ctx={ctx} />,
  },
  {
    key: "study-calendar",
    label: "Study Calendar",
    icon: CalendarDays,
    visible: (ctx) => ctx.isSignedIn,
    sidebar: false,
    render: (ctx) => <ClassesHub ctx={ctx} initial="calendar" />,
  },
  {
    key: "study-plan",
    label: "My Training Plan",
    icon: CalendarRange,
    visible: (ctx) => ctx.role === "Student",
    sidebar: false,
    render: (ctx) => <ClassesHub ctx={ctx} initial="plan" />,
  },
  {
    key: "notifications",
    label: "Notifications",
    icon: Bell,
    visible: (ctx) => ctx.isSignedIn,
    render: (ctx) => <NotificationsHub ctx={ctx} />,
  },
  {
    key: "notification-settings",
    label: "Notification settings",
    icon: Mail,
    visible: (ctx) => ctx.isSignedIn,
    sidebar: false,
    render: (ctx) => <NotificationsHub ctx={ctx} initial="settings" />,
  },
  {
    key: "notification-admin",
    label: "Notification centre",
    icon: Activity,
    visible: (ctx) => ctx.can("settings.manage"),
    sidebar: false,
    render: (ctx) => <NotificationsHub ctx={ctx} initial="admin" />,
  },
  {
    key: "self-paced",
    label: "Self-Paced Learning",
    icon: GraduationCap,
    visible: (ctx) => ctx.isSignedIn,
    sidebar: false,
    render: (ctx) => <LearningHub ctx={ctx} initial="self-paced" />,
  },
  {
    key: "study-materials",
    label: "Study Materials",
    icon: LibraryBig,
    visible: (ctx) => ctx.role === "Student",
    sidebar: false,
    render: (ctx) => <LearningHub ctx={ctx} initial="materials" />,
  },
  {
    key: "quizzes",
    label: "Quizzes",
    icon: FileQuestion,
    visible: (ctx) => ctx.canAny(...QUIZ_PERMISSIONS),
    sidebar: false,
    render: (ctx) => <AssessmentsHub ctx={ctx} initial="quizzes" />,
  },
  {
    key: "programs",
    label: (ctx) => ctx.canAny("programs.manage", "cohorts.manage") ? "Programmes & Cohorts" : "Attendance",
    icon: BookOpen,
    visible: (ctx) => ctx.canAny("programs.manage", "cohorts.manage", "attendance.manage", "attendance.own"),
    render: (ctx) => <AcademicSetupHub ctx={ctx} />,
  },
  {
    key: "cohorts",
    label: "Cohort Coordinator",
    icon: Boxes,
    visible: (ctx) => ctx.can("cohorts.manage"),
    sidebar: false,
    render: (ctx) => <AcademicSetupHub ctx={ctx} initial="cohorts" />,
  },
  {
    key: "attendance",
    label: "Attendance Sheet",
    icon: ClipboardCheck,
    visible: (ctx) => ctx.canAny("attendance.manage", "attendance.own"),
    sidebar: false,
    render: (ctx) => <AcademicSetupHub ctx={ctx} initial="attendance" />,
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
    key: "academic-calendar",
    label: "Academic Calendar",
    icon: CalendarRange,
    visible: (ctx) => ctx.canAny("programs.manage", "cohorts.manage", "academic_plans.manage", "settings.manage"),
    render: () => <AcademicCalendarAdmin />,
  },
  {
    key: "academic-reports",
    label: "Academic Reports",
    icon: FileText,
    visible: (ctx) =>
      ctx.canAny("reports.manage", "academic_plans.manage", "programs.manage", "cohorts.manage", "fees.manage") ||
      (!!ctx.role && ["Super Admin", "School Admin", "Director of Education", "Registrar", "Finance Officer", "Research Officer"].includes(ctx.role)),
    render: () => <AcademicReporting />,
  },
  {
    key: "assignments",
    label: (ctx) => (ctx.role === "Student" ? "Assessments & Results" : "Assessment & Results"),
    icon: NotebookPen,
    visible: (ctx) =>
      ctx.role === "Student" ||
      ctx.canAny("assignments.manage", "assignments.own", ...QUIZ_PERMISSIONS, "reports.manage", "grades.manage", "grades.configure", "grades.approve", "grades.issue", "grades.review_appeals"),
    render: (ctx) => <AssessmentsHub ctx={ctx} />,
  },
  {
    key: "my-grades",
    label: "My Grades & Report Cards",
    icon: GraduationCap,
    visible: (ctx) => ctx.role === "Student",
    render: () => <StudentReportCards />,
  },
  {
    key: "cohort-learning",
    label: (ctx) => (ctx.role === "Student" ? "Classes & Schedule" : "Classes & Timetable"),
    icon: CalendarDays,
    visible: (ctx) => ctx.role === "Student" || ctx.role === "Teacher-Instructor" || ctx.canAny("cohorts.manage", "academic_plans.manage", "academic_plans.approve", "timetable.manage"),
    render: (ctx) => <ClassesHub ctx={ctx} />,
  },
  {
    key: "cohort-management",
    label: "Cohort Management",
    icon: Layers3,
    visible: (ctx) => ctx.can("cohorts.manage") || ctx.role === "Teacher-Instructor",
    render: () => <CohortManagementCentre />,
  },
  {
    key: "timetable",
    label: "Timetable",
    icon: CalendarDays,
    visible: (ctx) => ctx.role === "Student" || ctx.canAny("timetable.manage", "cohorts.manage", "attendance.manage", "attendance.own", "programs.manage", "academic_plans.manage"),
    sidebar: false,
    render: (ctx) => <ClassesHub ctx={ctx} initial="timetable" />,
  },
  {
    key: "virtual-classroom",
    label: "Virtual Classroom",
    icon: Video,
    visible: (ctx) => ctx.isSignedIn,
    sidebar: false,
    render: (ctx) => <ClassesHub ctx={ctx} initial="classroom" />,
  },
  {
    key: "report-cards",
    label: (ctx) => (ctx.role === "Student" ? "My Grades & Report Cards" : ctx.canAny("grades.configure", "grades.approve", "grades.issue") ? "Academic Results & Report Cards" : (ctx.canAny("grades.sign_cohort_sponsor", "grades.sign_registrar", "grades.sign_doe_ceo") || (!!ctx.role && ["School Admin", "Program Director", "Coordinator", "Registrar", "Director of Education", "CEO", "Founder"].includes(ctx.role))) ? "Report Cards & Signatures" : "Report Cards"),
    icon: Award,
    visible: (ctx) => ctx.canAny("assignments.manage", "assignments.own", "reports.manage", "grades.manage", "grades.configure", "grades.approve", "grades.issue", "grades.sign_cohort_sponsor", "grades.sign_registrar", "grades.sign_doe_ceo") || ctx.role === "Student"
      || (!!ctx.role && ["School Admin", "Program Director", "Coordinator", "Registrar", "Director of Education", "CEO", "Founder"].includes(ctx.role)),
    sidebar: false,
    render: (ctx) => <AssessmentsHub ctx={ctx} initial="reports" />,
  },
  {
    key: "fees",
    label: (ctx) => (ctx.role === "Student" ? "Fees & Contributions" : "Finance & Records"),
    icon: Banknote,
    visible: (ctx) => ctx.role === "Student" || ctx.canAny("fees.view", "fees.manage"),
    render: (ctx) => <FinanceHub ctx={ctx} />,
  },
  {
    key: "certificates",
    label: (ctx) => (ctx.role === "Student" ? "My Certificates" : ctx.can("certificates.manage") ? "Certificates & Verification" : "Verification Hub"),
    icon: Award,
    visible: (ctx) => ctx.role === "Student" || ctx.canAny("certificates.manage", "verification.manage"),
    render: (ctx) => <CertificatesHub ctx={ctx} />,
  },
  {
    key: "verification",
    label: "Verification Hub",
    icon: ShieldQuestion,
    visible: (ctx) => ctx.isSignedIn && ctx.canAny("certificates.manage", "verification.manage"),
    sidebar: false,
    render: (ctx) => <CertificatesHub ctx={ctx} initial="verification" />,
  },
  {
    key: "announcements",
    label: "Bulletin Board",
    icon: Megaphone,
    visible: (ctx) => ctx.isSignedIn,
    render: (ctx) => <BulletinHub ctx={ctx} />,
  },
  {
    key: "promotions",
    label: "Promotions & Pop-up Manager",
    icon: Megaphone,
    visible: (ctx) => ctx.canAny("cms.manage", "announcements.manage"),
    sidebar: false,
    render: (ctx) => <WebsiteHub ctx={ctx} initial="promotions" />,
  },
  {
    key: "blog",
    label: "Blog",
    icon: Newspaper,
    visible: (ctx) => ctx.can("blog.manage"),
    sidebar: false,
    render: (ctx) => <WebsiteHub ctx={ctx} initial="blog" />,
  },
  {
    key: "policies",
    label: "School Policies",
    icon: Scale,
    visible: (ctx) => ctx.isSignedIn,
    sidebar: false,
    render: (ctx) => <HelpdeskHub ctx={ctx} initial="policies" />,
  },
  {
    key: "training-library",
    label: "Training Library",
    icon: LibraryBig,
    visible: (ctx) => ctx.canAny("materials.manage", "materials.approve", "lessons.manage", "courses.enroll", "library.manage"),
    sidebar: false,
    render: (ctx) => <LearningHub ctx={ctx} initial="library" />,
  },
  {
    key: "opportunities",
    label: "Vacancies & Businesses",
    icon: Briefcase,
    visible: (ctx) => ctx.canAny("cms.manage", "transparency.manage", "donations.manage"),
    sidebar: false,
    render: (ctx) => <WebsiteHub ctx={ctx} initial="opportunities" />,
  },
  {
    key: "website",
    label: "Website & Content",
    icon: Globe,
    visible: (ctx) => ctx.canAny("cms.manage", "announcements.manage", "blog.manage", "transparency.manage", "donations.manage"),
    render: (ctx) => <WebsiteHub ctx={ctx} />,
  },
  {
    key: "institutional-profile",
    label: "Institutional Profile Manager",
    icon: FileText,
    visible: (ctx) => ctx.canAny("cms.manage", "settings.manage"),
    render: () => <InstitutionalProfileManager />,
  },
  {
    key: "settings",
    label: "System Settings",
    icon: Settings,
    visible: (ctx) => ctx.can("settings.manage"),
    render: () => <AdminSystemSettings />,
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
    label: "Email & campaigns",
    icon: Mail,
    visible: (ctx) => ctx.canAny("settings.manage", "email.manage"),
    render: () => <EmailOutboxPanel />,
  },
  {
    key: "grade-templates",
    label: "Report & Grade Sheets",
    icon: NotebookPen,
    visible: (ctx) => ctx.canAny("assignments.manage", "assignments.own", "reports.manage", "grades.manage", "grades.configure", "grades.approve", "grades.issue"),
    sidebar: false,
    render: (ctx) => <AssessmentsHub ctx={ctx} initial="sheets" />,
  },
  {
    key: "finance-documents",
    label: "Invoices & Receipts",
    icon: FileText,
    visible: (ctx) => ctx.canAny("fees.view", "fees.manage") || ctx.role === "Student",
    sidebar: false,
    render: (ctx) => <FinanceHub ctx={ctx} initial="documents" />,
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
    visible: (ctx) => ctx.isSignedIn,
    sidebar: false,
    render: (ctx) => <HelpdeskHub ctx={ctx} initial="guide" />,
  },
  {
    key: "profile",
    label: "My Profile",
    icon: UserCircle,
    visible: (ctx) => ctx.isSignedIn,
    sidebar: false,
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
 * The list holds sidebar hub keys only; old child routes stay routable for
 * alerts and quick links and map to their parent hub for the active marker.
 */
const NAV_RELEVANCE_ORDER = [
  "dashboard",
  "messages",
  "notifications",
  "people",
  "admissions-inbox",
  "programs",
  "entrance-control",
  "course-player",
  "assignments",
  "my-grades",
  "cohort-learning",
  "cohort-management",
  "fees",
  "certificates",
  "announcements",
  "helpdesk",
  "insights",
  "website",
  "operations",
  "email-outbox",
  "broadcasts",
  "institutional-profile",
  "settings",
  "profile",
];

/** Old child views highlight their hub button in the sidebar. */
export const NAV_PARENT_VIEW: Record<string, string> = {
  "academic-planning": "course-player",
  "lesson-builder": "course-player",
  "self-paced": "course-player",
  "study-materials": "course-player",
  "training-library": "course-player",
  "quizzes": "assignments",
  "report-cards": "assignments",
  "grade-appeals": "assignments",
  "grade-templates": "assignments",
  "timetable": "cohort-learning",
  "study-calendar": "cohort-learning",
  "study-plan": "cohort-learning",
  "virtual-classroom": "cohort-learning",
  "finance-documents": "fees",
  "verification": "certificates",
  "promotions": "website",
  "blog": "website",
  "opportunities": "website",
  "cohorts": "cohort-management",
  "attendance": "programs",
  "policies": "helpdesk",
  "guide": "helpdesk",
  "notification-settings": "notifications",
  "notification-admin": "notifications",
};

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
 * Sidebar categories. Only hub keys appear here; child pages live inside the
 * hub tabs. Each group renders as an expandable section so the nav stays short
 * on phones and every visible module is reachable in one tap.
 */
export const PORTAL_NAV_GROUPS: { id: string; label: string; keys: string[] }[] = [
  { id: "overview", label: "Overview", keys: ["dashboard", "messages", "notifications", "insights"] },
  {
    id: "administration",
    label: "Administration",
    keys: ["people", "admissions-inbox", "programs", "entrance-control"],
  },
  {
    id: "learning",
    label: "Learning",
    keys: ["course-player", "assignments", "my-grades", "cohort-learning", "cohort-management"],
  },
  {
    id: "finance",
    label: "Finance & Records",
    keys: ["fees", "certificates"],
  },
  {
    id: "community",
    label: "Support & Information",
    keys: ["announcements", "helpdesk"],
  },
  {
    id: "system",
    label: "System & Resources",
    keys: ["website", "institutional-profile", "operations", "email-outbox", "broadcasts", "settings"],
  },
];
