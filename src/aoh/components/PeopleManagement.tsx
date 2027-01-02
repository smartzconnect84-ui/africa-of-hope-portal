import { useEffect, useState } from "react";
import UserAvatar from "@/aoh/components/UserAvatar";
import { displayRole } from "@/aoh/lib/roleDisplay";
import { accountId } from "@/aoh/lib/identifiers";
import { toast } from "sonner";
import {
  Users,
  Search,
  Plus,
  Check,
  X,
  Mail,
  Phone,
  KeyRound,
  UserCheck,
  UserX,
  Loader2,
  Link2,
  Trash2,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { usePermissions } from "../hooks/usePermission";
import { permissionLabelsFor, roleListFrom } from "../lib/permissions";
import type { Role, User } from "../types";
import { Button } from "@/aoh/components/ui/button";
import { Badge } from "@/aoh/components/ui/badge";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Checkbox } from "@/aoh/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/aoh/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/aoh/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/aoh/components/ui/dropdown-menu";
import { EmptyState, SectionHeader, panelClass } from "./Navigation";
import { staffRoleGuideFor } from "../data/staffRoles";
import DataTools from "./DataTools";
import { UserProfileDialog } from "./DirectoryMessaging";
import { openMessengerChat } from "@/aoh/lib/messaging";
import { useIsOnline } from "@/aoh/lib/presence";
import CongratulationsAction from './CongratulationsAction';
import { supabase } from "@/aoh/integrations/supabase/client";
import { loadEntrancePasses, loadRequirePass } from "@/aoh/lib/entranceTest";
import { cn } from "@/aoh/lib/utils";
import { isPendingApplicationStatus, workflowStatusLabel } from "@/aoh/lib/applicationStatus";

const TH = "px-3 py-2 text-left align-top text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const TD = "px-3 py-3 align-top text-sm text-slate-700";

function statusBadge(status: string) {
  const map: Record<string, string> = {
    Active: "bg-emerald-100 text-emerald-800",
    Approved: "bg-emerald-100 text-emerald-800",
    Suspended: "bg-rose-100 text-rose-700",
    Rejected: "bg-rose-100 text-rose-700",
    "Pending Approval": "bg-amber-100 text-amber-800",
    "Pending Review": "bg-amber-100 text-amber-800",
    "Under Review": "bg-sky-100 text-sky-800",
    "Additional Information Required": "bg-amber-100 text-amber-800",
    "Awaiting Payment": "bg-amber-100 text-amber-800",
  };
  return (
    <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold", map[status] ?? "bg-slate-100 text-slate-600")}>
      {status}
    </span>
  );
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

type Tab = "staff" | "students" | "applicants" | "parents";

export default function PeopleManagement({ initialTab = "staff" }: { initialTab?: Tab } = {}) {
  const { state, currentUser } = useApp();
  const { isSuperAdmin, can } = usePermissions();
  const [tab, setTab] = useState<Tab>(initialTab);

  const canSeeStaff = can("staff.manage") || can("people.view");
  const canSeeStudents = can("students.manage") || can("people.view");
  const canSeeParents = can("staff.manage") || can("students.manage") || can("people.view");

  return (
    <div className="min-w-0 space-y-5">
      <SectionHeader
        title="Staff & Students"
        subtitle="Everyone with an account on the portal, in one directory."
      />
      <DataTools
        name="directory"
        rows={state.users}
        columns={[
          { key: "name", label: "Name" },
          { key: "email", label: "Email" },
          { key: "role", label: "Role" },
          { key: "status", label: "Status" },
        ]}
      />

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-100 bg-white p-1.5 shadow-sm min-[440px]:grid-cols-4">
        {([
          ["staff", "Staff"],
          ["students", "Students"],
          ["applicants", "Applicants"],
          ["parents", "Parents"],
        ] as [Tab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            data-component-id={`people-tab-${key}`}
            className={cn(
              "min-w-0 rounded-xl px-1.5 py-2 text-xs font-medium transition sm:px-4 sm:text-sm",
              tab === key ? "bg-emerald-800 text-white" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "staff" && (canSeeStaff ? <StaffTab currentUser={currentUser} isSuperAdmin={isSuperAdmin} /> : <NoAccess />)}
      {tab === "students" && (canSeeStudents ? <StudentsTab /> : <NoAccess />)}
      {tab === "applicants" && (canSeeStudents ? <ApplicantsTab /> : <NoAccess />)}
      {tab === "parents" && (canSeeParents ? <ParentsTab /> : <NoAccess />)}
    </div>
  );
}

function NoAccess() {
  return <EmptyState icon={UserX} title="No access" hint="You don't have permission to view this list." />;
}

/* ----------------------------- Staff tab ----------------------------- */

function StaffTab({ currentUser, isSuperAdmin }: { currentUser: User | null; isSuperAdmin: boolean }) {
  const { state, adminUsers } = useApp();
  const { can } = usePermissions();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<"All" | Role>("All");
  const [addOpen, setAddOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewUser, setViewUser] = useState<User | null>(null);
  const isOnline = useIsOnline();
  const staffRoles: Role[] = roleListFrom(state.roles).filter((r) => r !== "Student" && r !== "Parent/Guardian");

  const canManage = can("staff.manage");
  const staff = state.users.filter((u) => staffRoles.includes(u.role));
  const filtered = staff.filter(
    (u) =>
      (role === "All" || u.role === role) &&
      (u.name.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase())),
  );

  const roleOptions: Role[] = staffRoles.filter((r) => isSuperAdmin || r !== "Super Admin");

  async function run(id: string, action: string, body: Record<string, unknown>) {
    setBusyId(id);
    await adminUsers(action, { user_id: id, ...body });
    setBusyId(null);
  }

  return (
    <div className="space-y-4">
      <div className={cn(panelClass, "p-4")}>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="relative min-w-0 flex-1 basis-full sm:min-w-[220px] sm:basis-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff by name or email" className="pl-9" />
          </div>
          <Select value={role} onValueChange={(v) => setRole(v as "All" | Role)}>
            <SelectTrigger className="w-full sm:w-44" data-component-id="people-filter-role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All roles</SelectItem>
              {staffRoles.map((r) => (
                <SelectItem key={r} value={r}>
                  {displayRole(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {canManage && (
            <Button onClick={() => setAddOpen(true)} className="w-full bg-emerald-700 hover:bg-emerald-800 sm:w-auto" data-component-id="people-add-staff">
              <Plus className="mr-1.5 h-4 w-4" /> Add staff member
            </Button>
          )}
        </div>
      </div>

      <div className={cn(panelClass, "hidden min-w-0 overflow-hidden min-[1400px]:block")}>
        <div className="min-w-0 overflow-hidden">
          <table className="w-full">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className={TH}>Name</th>
                <th className={TH}>Contact</th>
                <th className={TH}>Role</th>
                <th className={TH}>Status</th>
                <th className={TH}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6">
                    <EmptyState icon={Users} title="No staff match this filter" hint="Adjust the search or role filter." />
                  </td>
                </tr>
              )}
              {filtered.map((u) => {
                const isSelf = u.id === currentUser?.id;
                const isSuperAdminTarget = u.role === "Super Admin";
                const lockedByRank = isSuperAdminTarget && !isSuperAdmin;
                const rowSlug = slug(u.name);
                return (
                  <tr key={u.id} className="border-b border-slate-50 last:border-0 hover:bg-emerald-50/40">
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        <div>
                          <button type="button" onClick={() => setViewUser(u)} title={`View ${u.name}'s profile`} className="flex items-center gap-1.5 text-left font-medium text-slate-800 underline-offset-2 hover:text-emerald-800 hover:underline">
                            <UserAvatar user={u} className="h-7 w-7 text-[10px]" />
                            {u.name}
                          </button>
                          <p className="max-w-64 break-all font-mono text-[10px] text-emerald-800">ID: {accountId(u)}</p>
                          {u.title && <p className="text-[11px] text-slate-500">{u.title}</p>}
                        </div>
                      </div>
                    </td>
                    <td className={TD}>
                      <span className="block break-words text-slate-600">{u.email}</span>
                      <span className="block break-words text-[11px] text-slate-400">{u.phone}</span>
                    </td>
                    <td className={TD}>
                      {canManage && !isSelf && !lockedByRank ? (
                        <Select
                          value={u.role}
                          onValueChange={(v) => run(u.id, "update", { role: v })}
                        >
                          <SelectTrigger className="h-8 w-36 xl:w-44" data-component-id={`people-edit-role-${rowSlug}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {roleOptions.map((r) => (
                              <SelectItem key={r} value={r}>
                                {displayRole(r)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge variant="secondary" className="bg-slate-100 text-slate-700">
                          {displayRole(u.role)}
                        </Badge>
                      )}
                    </td>
                    <td className={TD}>{statusBadge(u.status)}</td>
                    <td className={TD}>
                      {canManage && !isSelf && !lockedByRank ? (
                        <StaffActions
                          user={u}
                          busy={busyId === u.id}
                          rowSlug={rowSlug}
                          onSuspend={() => run(u.id, "update", { status: u.status === "Active" ? "Suspended" : "Active" })}
                          onResetEmail={() => run(u.id, "reset_password", { mode: "email" })}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">{isSelf ? "This is you" : "Locked"}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-3 min-[1400px]:hidden">
        {filtered.length === 0 && (
          <div className={cn(panelClass, "p-4")}>
            <EmptyState icon={Users} title="No staff match this filter" hint="Adjust the search or role filter." />
          </div>
        )}
        {filtered.map((u) => {
          const isSelf = u.id === currentUser?.id;
          const isSuperAdminTarget = u.role === "Super Admin";
          const lockedByRank = isSuperAdminTarget && !isSuperAdmin;
          const rowSlug = slug(u.name);
          return (
            <article key={u.id} className={cn(panelClass, "min-w-0 p-3")}>
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => setViewUser(u)} title={`View ${u.name}'s profile`} className="flex min-w-0 items-center gap-1.5 text-left text-sm font-semibold text-slate-800 underline-offset-2 hover:text-emerald-800 hover:underline">
                    <UserAvatar user={u} className="h-7 w-7 shrink-0 text-[10px]" />
                    <span className="min-w-0 break-words">{u.name}</span>
                  </button>
                  <p className="break-all font-mono text-[10px] text-emerald-800">ID: {accountId(u)}</p>
                  {u.title && <p className="text-[11px] text-slate-500">{u.title}</p>}
                  <p className="mt-1 break-words text-xs text-slate-600">{u.email}</p>
                  <p className="text-[11px] text-slate-400">{u.phone}</p>
                </div>
                <div className="shrink-0">{statusBadge(u.status)}</div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                {canManage && !isSelf && !lockedByRank ? (
                  <>
                    <Select value={u.role} onValueChange={(v) => run(u.id, "update", { role: v })}>
                      <SelectTrigger className="h-9 w-full" data-component-id={`people-edit-role-${rowSlug}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {roleOptions.map((r) => (
                          <SelectItem key={r} value={r}>
                            {displayRole(r)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <StaffActions
                      user={u}
                      busy={busyId === u.id}
                      rowSlug={rowSlug}
                      onSuspend={() => run(u.id, "update", { status: u.status === "Active" ? "Suspended" : "Active" })}
                      onResetEmail={() => run(u.id, "reset_password", { mode: "email" })}
                    />
                  </>
                ) : (
                  <span className="text-xs text-slate-400">{isSelf ? "This is you" : "Locked"}</span>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {canManage && <AddStaffDialog open={addOpen} onOpenChange={setAddOpen} isSuperAdmin={isSuperAdmin} />}
      <UserProfileDialog user={viewUser} online={viewUser ? isOnline(viewUser.id) : false} onClose={() => setViewUser(null)} onMessage={(v) => { setViewUser(null); openMessengerChat({ peerId: v.id }); }} />
    </div>
  );
}

function StaffActions({
  user,
  busy,
  rowSlug,
  onSuspend,
  onResetEmail,
}: {
  user: User;
  busy: boolean;
  rowSlug: string;
  onSuspend: () => void;
  onResetEmail: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <CongratulationsAction user={user} />
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={onSuspend}
        data-component-id={user.status === "Active" ? `people-suspend-${rowSlug}` : `people-activate-${rowSlug}`}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : user.status === "Active" ? (
          <>
            <UserX className="mr-1 h-3.5 w-3.5" /> Suspend
          </>
        ) : (
          <>
            <UserCheck className="mr-1 h-3.5 w-3.5" /> Activate
          </>
        )}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" data-component-id={`people-reset-${rowSlug}`}>
            <KeyRound className="mr-1 h-3.5 w-3.5" /> Reset
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onResetEmail} data-component-id={`people-resend-${rowSlug}`}>
            <Mail className="mr-2 h-3.5 w-3.5" /> Email a reset link
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="hidden text-[11px] text-slate-400 sm:inline" title="Permanent deletion is disabled to preserve school records">
        Deletion disabled — use Suspend
      </span>
    </div>
  );
}

function AddStaffDialog({
  open,
  onOpenChange,
  isSuperAdmin,
  allowedRoles,
  initialRole,
  title = "Add staff member",
  description = "Create a staff account and assign a role. One email = one account (User, Admin or Staff). Email addresses can only be changed at the user's request via the school office.",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSuperAdmin: boolean;
  allowedRoles?: Role[];
  initialRole?: Role;
  title?: string;
  description?: string;
}) {
  const { state, adminUsers } = useApp();
  const defaultRole = initialRole ?? "Teacher-Instructor";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>(defaultRole);
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const roleOptions = allowedRoles ?? roleListFrom(state.roles).filter((r) => r !== "Student" && r !== "Parent/Guardian" && (isSuperAdmin || r !== "Super Admin"));
  const roleGuide = staffRoleGuideFor(role);

  function reset() {
    setSubmitError(null);
    setName("");
    setEmail("");
    setPhone("");
    setRole(defaultRole);
    setPassword("");
  }

  async function submit() {
    setSubmitError(null);
    if (!name.trim() || !email.trim()) {
      const msg = "Name and email are required.";
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    const normalized = email.trim().toLowerCase();
    const clash = state.users.find((u) => u.email.trim().toLowerCase() === normalized);
    if (clash) {
      const msg = `An account with this email already exists (${displayRole(clash.role)}). One email can only be used for one account (User, Admin or Staff) — ask the holder to sign in instead. Email changes only at the user's request via the school office.`;
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      const msg = "Enter a valid email address.";
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    setSubmitting(true);
    const err = await adminUsers("create", {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      role,
      password: password.trim() || undefined,
    });
    setSubmitting(false);
    if (!err) {
      reset();
      onOpenChange(false);
    } else {
      // Keep the dialog open with values preserved so the real server
      // reason stays visible instead of a disappearing toast.
      setSubmitError(err);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent
        className="max-h-[calc(100dvh-1.5rem)] max-w-lg overflow-y-auto overscroll-contain"
        data-component-id="add-staff-close"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Full name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} data-component-id="add-staff-name" />
            </div>
            <div>
              <Label>Email</Label>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" data-component-id="add-staff-email" />
              <p className="mt-1 text-xs text-slate-500">One email = one account across User, Admin and Staff.</p>
            </div>
          </div>
          <div>
            <Label>Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} data-component-id="add-staff-phone" />
          </div>
          <div>
            <Label className="mb-2 block">Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger data-component-id="add-staff-role-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roleOptions.map((r) => (
                  <SelectItem key={r} value={r} data-component-id={`add-staff-role-${slug(r)}`}>
                    {displayRole(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {roleGuide && (
              <div className="mt-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">{displayRole(role)} can do</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-emerald-900">
                  {permissionLabelsFor(role).map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-amber-900"><span className="font-semibold">Cannot do: </span>{roleGuide.limits}</p>
              </div>
            )}
          </div>
          <div>
            <Label>Password (optional)</Label>
            <Input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="text"
              placeholder="Leave blank to email a set-password link"
            />
          </div>
        </div>
        {submitError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{submitError}</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-component-id="add-staff-cancel">
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting} className="bg-emerald-700 hover:bg-emerald-800" data-component-id="add-staff-submit">
            {submitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            Create account
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------- Parents tab ----------------------------- */

type ParentLink = {
  id: string;
  parent_id: string;
  student_id: string;
  relationship: string;
  created_at: string;
};

function ParentsTab() {
  const { state, currentUser } = useApp();
  const { isSuperAdmin, can } = usePermissions();
  const [addOpen, setAddOpen] = useState(false);
  const [links, setLinks] = useState<ParentLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(true);
  const [linkError, setLinkError] = useState("");
  const [parentId, setParentId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [relationship, setRelationship] = useState("Guardian");
  const [saving, setSaving] = useState(false);

  const canManageParents = can("staff.manage");
  const canLink = can("students.manage") || can("staff.manage");
  const parents = state.users.filter((u) => u.role === "Parent/Guardian");
  const students = state.users.filter((u) => u.role === "Student");

  const loadLinks = async () => {
    setLoadingLinks(true);
    setLinkError("");
    try {
      const { data, error } = await supabase
        .from("parent_links")
        .select("id,parent_id,student_id,relationship,created_at")
        .order("created_at", { ascending: false });
      if (error) {
        const message = /does not exist|schema cache/i.test(error.message)
          ? "Family links are not set up yet. Ask an administrator to apply the latest database migration."
          : error.message;
        throw new Error(message);
      }
      setLinks((data ?? []) as ParentLink[]);
    } catch (error) {
      setLinkError(error instanceof Error ? error.message : "Could not load family links.");
      setLinks([]);
    } finally {
      setLoadingLinks(false);
    }
  };

  useEffect(() => {
    if (canLink) void loadLinks();
    else setLoadingLinks(false);
  }, [canLink]);

  const userName = (id: string) => state.users.find((u) => u.id === id)?.name ?? "Unknown user";

  const addLink = async () => {
    if (!parentId || !studentId) {
      toast.error("Choose a parent/guardian and a student.");
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from("parent_links").insert({
        parent_id: parentId,
        student_id: studentId,
        relationship: relationship.trim() || "Guardian",
        created_by: currentUser?.id ?? null,
      });
      if (error) {
        toast.error(/duplicate key/i.test(error.message) ? "This student is already linked to that parent/guardian." : error.message);
        return;
      }
      toast.success("Student linked.");
      setStudentId("");
      setRelationship("Guardian");
      await loadLinks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not link the student.");
    } finally {
      setSaving(false);
    }
  };

  const removeLink = async (link: ParentLink) => {
    const { error } = await supabase.from("parent_links").delete().eq("id", link.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Link removed.");
    setLinks((rows) => rows.filter((row) => row.id !== link.id));
  };

  return (
    <div className="space-y-4">
      <div className={cn(panelClass, "p-4")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Parent/Guardian accounts</h3>
            <p className="mt-1 text-xs text-slate-500">
              Read-only family accounts. A linked parent sees only the summary for their linked students.
            </p>
          </div>
          {canManageParents && (
            <Button onClick={() => setAddOpen(true)} className="bg-emerald-700 hover:bg-emerald-800" data-component-id="parents-add">
              <Plus className="mr-1.5 h-4 w-4" /> Add parent account
            </Button>
          )}
        </div>
        {parents.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
            No parent/guardian accounts yet. Use “Add parent account” to create one.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {parents.map((parent) => (
              <li key={parent.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-slate-800">{parent.name}</p>
                  <p className="break-all text-[11px] text-slate-500">{parent.email}</p>
                </div>
                <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold", parent.status === "Active" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600")}>
                  {parent.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {canLink && (
        <div className={cn(panelClass, "space-y-4 p-4")}>
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Link2 className="h-4 w-4 text-emerald-700" /> Family links
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Link a Parent/Guardian account to a student. The parent can then see a read-only summary of attendance,
              programmes, certificates and recorded payments for that student.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label className="mb-1.5 block">Parent/Guardian</Label>
              <Select value={parentId} onValueChange={setParentId}>
                <SelectTrigger aria-label="Choose parent or guardian">
                  <SelectValue placeholder="Choose parent" />
                </SelectTrigger>
                <SelectContent>
                  {parents.length === 0 && <SelectItem value="__none" disabled>No parent accounts yet</SelectItem>}
                  {parents.map((parent) => (
                    <SelectItem key={parent.id} value={parent.id}>{parent.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1.5 block">Student</Label>
              <Select value={studentId} onValueChange={setStudentId}>
                <SelectTrigger aria-label="Choose student">
                  <SelectValue placeholder="Choose student" />
                </SelectTrigger>
                <SelectContent>
                  {students.map((student) => (
                    <SelectItem key={student.id} value={student.id}>{student.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1.5 block">Relationship</Label>
              <Input value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="Mother, Father, Guardian" maxLength={40} />
            </div>
            <div className="flex items-end">
              <Button onClick={() => void addLink()} disabled={saving || !parentId || !studentId} className="w-full bg-emerald-700 hover:bg-emerald-800">
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Link2 className="mr-1.5 h-4 w-4" />}
                Link student
              </Button>
            </div>
          </div>

          {loadingLinks ? (
            <p role="status" className="text-sm text-slate-600">Loading family links…</p>
          ) : linkError ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{linkError}</p>
          ) : links.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">
              No students are linked to a parent account yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {links.map((link) => (
                <li key={link.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0 text-sm text-slate-700">
                    <span className="font-medium">{userName(link.parent_id)}</span>
                    <span className="text-slate-500"> ({link.relationship}) → </span>
                    <span className="font-medium">{userName(link.student_id)}</span>
                    <span className="block text-[11px] text-slate-400">Linked {new Date(link.created_at).toLocaleDateString()}</span>
                  </div>
                  <Button size="sm" variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-50" onClick={() => void removeLink(link)}>
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {canManageParents && (
        <AddStaffDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          isSuperAdmin={isSuperAdmin}
          allowedRoles={["Parent/Guardian"]}
          initialRole="Parent/Guardian"
          title="Add parent or guardian"
          description="Create a read-only Parent/Guardian account. One email = one account. After creating it, link the student below."
        />
      )}
    </div>
  );
}

/* --------------------------- Students tab ---------------------------- */

function StudentsTab() {
  const { state, toggleStudentStatus, adminUsers, currentUser } = useApp();
  const { can } = usePermissions();
  const [q, setQ] = useState("");
  const [program, setProgram] = useState("All");
  const [status, setStatus] = useState("All");
  const [assignFor, setAssignFor] = useState<User | null>(null);
  const [viewUser, setViewUser] = useState<User | null>(null);
  const isOnline = useIsOnline();

  const canManage = can("students.manage");
  const students = state.users.filter((u) => u.role === "Student" && !isPendingApplicationStatus(u.status));
  const filtered = students.filter(
    (u) =>
      (program === "All" || u.programIds.includes(program)) &&
      (status === "All" || u.status === status) &&
      (u.name.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <div className="space-y-4">
      <div className={cn(panelClass, "p-4")}>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="relative min-w-0 flex-1 basis-full sm:min-w-[220px] sm:basis-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students" className="pl-9" />
          </div>
          <Select value={program} onValueChange={setProgram}>
            <SelectTrigger className="w-full sm:w-48" data-component-id="students-filter-program">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All programmes</SelectItem>
              {state.programs.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full sm:w-40" data-component-id="students-filter-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["All", "Active", "Suspended"].map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className={cn(panelClass, "hidden min-w-0 overflow-hidden min-[1400px]:block")}>
        <div className="min-w-0 overflow-hidden">
          <table className="w-full">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className={TH}>Name</th>
                <th className={TH}>Contact</th>
                <th className={TH}>Programmes</th>
                <th className={TH}>Status</th>
                <th className={TH}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6">
                    <EmptyState icon={Users} title="No students match this filter" hint="Adjust the search or filters." />
                  </td>
                </tr>
              )}
              {filtered.map((u) => {
                const rowSlug = slug(u.name);
                return (
                  <tr key={u.id} className="border-b border-slate-50 last:border-0 hover:bg-emerald-50/40">
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        <div><button type="button" onClick={() => setViewUser(u)} title={`View ${u.name}'s profile`} className="flex items-center gap-1.5 text-left font-medium text-slate-800 underline-offset-2 hover:text-emerald-800 hover:underline"><UserAvatar user={u} className="h-7 w-7 text-[10px]" />{u.name}</button><p className="max-w-64 break-all font-mono text-[10px] text-emerald-800">ID: {accountId(u)}</p></div>
                      </div>
                    </td>
                    <td className={TD}>
                      <span className="block break-words text-slate-600">{u.email}</span>
                      <span className="block break-words text-[11px] text-slate-400">{u.phone}</span>
                    </td>
                    <td className={cn(TD, "break-words")}>
                      {u.programIds.map((p) => state.programs.find((x) => x.id === p)?.title).filter(Boolean).join(", ") || "-"}
                    </td>
                    <td className={TD}>{statusBadge(u.status)}</td>
                    <td className={TD}>
                      <div className="flex items-center gap-1.5">
                        {canManage && <CongratulationsAction user={u} />}
                        {canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setAssignFor(u)}
                            data-component-id={`students-cohort-${rowSlug}`}
                          >
                            Assign
                          </Button>
                        )}
                        {canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => { const error = await toggleStudentStatus(u.id); if (error) toast.error(error); else toast.success(`${u.name} status updated`); }}
                            data-component-id={u.status === "Active" ? `students-suspend-${rowSlug}` : `students-reactivate-${rowSlug}`}
                          >
                            {u.status === "Active" ? "Suspend" : "Reinstate"}
                          </Button>
                        )}
                        {canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => adminUsers("reset_password", { user_id: u.id, mode: "email" })}
                            data-component-id={`students-reset-${rowSlug}`}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-3 min-[1400px]:hidden">
        {filtered.length === 0 && (
          <div className={cn(panelClass, "p-4")}>
            <EmptyState icon={Users} title="No students match this filter" hint="Adjust the search or filters." />
          </div>
        )}
        {filtered.map((u) => {
          const rowSlug = slug(u.name);
          return (
            <article key={u.id} className={cn(panelClass, "min-w-0 p-3")}>
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => setViewUser(u)} title={`View ${u.name}'s profile`} className="flex min-w-0 items-center gap-1.5 text-left text-sm font-semibold text-slate-800 underline-offset-2 hover:text-emerald-800 hover:underline">
                    <UserAvatar user={u} className="h-7 w-7 shrink-0 text-[10px]" />
                    <span className="min-w-0 break-words">{u.name}</span>
                  </button>
                  <p className="break-all font-mono text-[10px] text-emerald-800">ID: {accountId(u)}</p>
                  <p className="mt-1 break-words text-xs text-slate-600">{u.email}</p>
                  <p className="break-words text-[11px] text-slate-400">{u.phone || "No phone"}</p>
                  <p className="mt-1 break-words text-xs font-medium text-emerald-800">
                    {u.programIds.map((p) => state.programs.find((x) => x.id === p)?.title).filter(Boolean).join(", ") || "No programme yet"}
                  </p>
                </div>
                <div className="shrink-0">{statusBadge(u.status)}</div>
              </div>
              {canManage && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                  <CongratulationsAction user={u} />
                  <Button size="sm" variant="outline" className="h-9" onClick={() => setAssignFor(u)} data-component-id={`students-cohort-${rowSlug}`}>
                    Assign
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9"
                    onClick={async () => { const error = await toggleStudentStatus(u.id); if (error) toast.error(error); else toast.success(`${u.name} status updated`); }}
                    data-component-id={u.status === "Active" ? `students-suspend-${rowSlug}` : `students-reactivate-${rowSlug}`}
                  >
                    {u.status === "Active" ? "Suspend" : "Reinstate"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9"
                    onClick={() => adminUsers("reset_password", { user_id: u.id, mode: "email" })}
                    aria-label={`Email a password reset link to ${u.name}`}
                    data-component-id={`students-reset-${rowSlug}`}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {assignFor && <AssignDialog user={assignFor} onOpenChange={(o) => !o && setAssignFor(null)} />}
      <UserProfileDialog user={viewUser} online={viewUser ? isOnline(viewUser.id) : false} onClose={() => setViewUser(null)} onMessage={(v) => { setViewUser(null); openMessengerChat({ peerId: v.id }); }} />
    </div>
  );
}

function AssignDialog({ user, onOpenChange }: { user: User; onOpenChange: (open: boolean) => void }) {
  const { state, assignStudent } = useApp();
  const [programIds, setProgramIds] = useState<string[]>(user.programIds);
  const [cohortIds, setCohortIds] = useState<string[]>(user.cohortIds);
  const [saving, setSaving] = useState(false);

  const availableCohorts = state.cohorts.filter((c) => programIds.includes(c.programId));

  function toggleProgram(id: string) {
    setProgramIds((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id];
      setCohortIds((cur) => cur.filter((cid) => next.includes(state.cohorts.find((c) => c.id === cid)?.programId ?? "")));
      return next;
    });
  }

  function toggleCohort(id: string) {
    setCohortIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  }

  async function save() {
    setSaving(true);
    const err = await assignStudent(user.id, programIds, cohortIds);
    setSaving(false);
    if (!err) onOpenChange(false);
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Assign {user.name}</DialogTitle>
          <DialogDescription>Choose programmes, then the cohorts within them.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label className="mb-2 block">Programmes</Label>
            <div className="space-y-1.5">
              {state.programs.map((p) => (
                <label key={p.id} className="flex items-center gap-2 rounded-lg border border-slate-100 p-2 text-sm">
                  <Checkbox checked={programIds.includes(p.id)} onCheckedChange={() => toggleProgram(p.id)} />
                  {p.title}
                </label>
              ))}
            </div>
          </div>
          <div>
            <Label className="mb-2 block">Cohorts</Label>
            {availableCohorts.length === 0 ? (
              <p className="text-xs text-slate-500">Choose a programme to see its cohorts.</p>
            ) : (
              <div className="space-y-1.5">
                {availableCohorts.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 rounded-lg border border-slate-100 p-2 text-sm">
                    <Checkbox checked={cohortIds.includes(c.id)} onCheckedChange={() => toggleCohort(c.id)} />
                    {c.name}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving} className="bg-emerald-700 hover:bg-emerald-800">
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            Save assignment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------- Applicants tab ---------------------------- */

function ApplicantsTab() {
  const { state, approveApplicant, rejectApplicant, setApplicantStatus, currentUser } = useApp();
  const [viewUser, setViewUser] = useState<User | null>(null);
  const isOnline = useIsOnline();
  const pending = state.users.filter((u) => u.role === "Student" && isPendingApplicationStatus(u.status));
  const [assignFor, setAssignFor] = useState<User | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const [passContacts, setPassContacts] = useState<Set<string>>(new Set());
  const [requirePass] = useState(loadRequirePass);

  useEffect(() => {
    const local = new Set(loadEntrancePasses().filter((p) => p.passed).map((p) => p.contact.trim().toLowerCase()));
    setPassContacts(local);
    (async () => {
      try {
        const { data } = await supabase.from("entrance_test_results").select("contact,passed").eq("passed", true).limit(500);
        if (data) {
          setPassContacts((prev) => {
            const next = new Set(prev);
            (data as { contact: string }[]).forEach((r) => { if (r.contact) next.add(r.contact.trim().toLowerCase()); });
            return next;
          });
        }
      } catch { /* backend optional until migration applied */ }
    })();
  }, []);

  function hasPass(u: User) {
    const cands = [u.phone, u.email, u.name].map((s) => (s || "").trim().toLowerCase()).filter(Boolean);
    return cands.some((c) => passContacts.has(c));
  }

  async function moveStatus(u: User, status: "Submitted" | "Under Review" | "Awaiting Payment" | "Payment Verification") {
    setApproving(u.id);
    try {
      const error = await setApplicantStatus(u.id, status);
      if (error) { toast.error(error); return; }
      toast.success(`${u.name} moved to ${status}.`);
    } finally { setApproving(null); }
  }

  async function approve(u: User) {
    if (requirePass && !hasPass(u)) {
      toast.error(`${u.name} has no passing entrance test yet — ask them to take it before approval.`, { description: "Entrance control: passing test required." });
      return;
    }
    setApproving(u.id);
    try {
      const error = await approveApplicant(u.id);
      if (error) { toast.error(error); return; }
      toast.success(`${u.name} approved. Welcome email automation requires the deployed backend; check Email outbox for delivery status.`);
    } finally { setApproving(null); }
  }

  return (
    <div className="space-y-4">
      <div className={cn(panelClass, "p-4")}>
        {pending.length === 0 ? (
          <EmptyState icon={UserCheck} title="No pending applications" hint="New public registrations will appear here." />
        ) : (
          <div className="space-y-2">
            {pending.map((u) => {
              const rowSlug = slug(u.name);
              return (
                <div key={u.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-800"><UserAvatar user={u} className="h-7 w-7 text-[10px]" /><button type="button" onClick={() => setViewUser(u)} title={`View ${u.name}'s profile`} className="underline-offset-2 hover:text-emerald-800 hover:underline">{u.name}</button> {hasPass(u) ? <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Entrance passed</span> : <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">No entrance pass</span>}</p>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 break-all text-[11px] text-slate-500">
                        <Mail className="h-3 w-3 shrink-0" /> {u.email}
                        <Phone className="h-3 w-3 shrink-0" /> {u.phone}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={workflowStatusLabel(u.status)} onValueChange={(value) => void moveStatus(u, value as "Submitted" | "Under Review" | "Awaiting Payment" | "Payment Verification")}>
                      <SelectTrigger className="h-8 w-[180px] text-xs" aria-label={`Application status for ${u.name}`} disabled={approving !== null}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["Submitted", "Under Review", "Awaiting Payment", "Payment Verification"].map((status) => (
                          <SelectItem key={status} value={status}>{status}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <CongratulationsAction user={u} />
                    <Button size="sm" variant="outline" onClick={() => setAssignFor(u)} data-component-id={`students-cohort-${rowSlug}`}>
                      Assign first
                    </Button>
                    <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => approve(u)} disabled={approving !== null} data-component-id={`students-approve-${rowSlug}`}>
                      <Check className="mr-1 h-3.5 w-3.5" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-rose-600"
                      onClick={async () => { const error = await rejectApplicant(u.id); if (error) toast.error(error); else toast.success(`${u.name} declined`); }}
                      data-component-id={`students-reject-${rowSlug}`}
                    >
                      <X className="mr-1 h-3.5 w-3.5" /> Decline
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {assignFor && <AssignDialog user={assignFor} onOpenChange={(o) => !o && setAssignFor(null)} />}
      <UserProfileDialog user={viewUser} online={viewUser ? isOnline(viewUser.id) : false} onClose={() => setViewUser(null)} onMessage={(v) => { setViewUser(null); openMessengerChat({ peerId: v.id }); }} />
    </div>
  );
}
