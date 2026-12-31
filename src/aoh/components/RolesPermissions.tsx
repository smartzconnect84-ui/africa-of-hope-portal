import { STAFF_ROLE_GUIDE } from "@/aoh/data/staffRoles";
import { displayRole } from "@/aoh/lib/roleDisplay";
import { useState } from "react";
import { CheckCircle2, KeyRound, Lock, RotateCcw, Search, ShieldCheck, Users } from "lucide-react";
import { useApp } from "../context/AppContext";
import { usePermissions } from "../hooks/usePermission";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, permissionLabelsFor, roleListFrom, type PermissionKey } from "../lib/permissions";
import type { Role } from "../types";
import { Badge } from "@/aoh/components/ui/badge";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Switch } from "@/aoh/components/ui/switch";
import { EmptyState, Reveal, SectionHeader, panelClass } from "./Navigation";
import { cn } from "@/aoh/lib/utils";

/**
 * Visual role directory + permission editor. The cards work like the Staff
 * and Students directory: pick a role, then see and change its permissions in
 * one clear panel. Super Admin stays locked on.
 */
export default function RolesPermissions() {
  const { state, setRolePermission, resetRolePermissions } = useApp();
  const { isSuperAdmin } = usePermissions();
  const staffAndStudentRoles = roleListFrom(state.roles).filter((r) => r !== "Super Admin") as Exclude<Role, "Super Admin">[];
  const [activeRole, setActiveRole] = useState<Exclude<Role, "Super Admin">>(staffAndStudentRoles[0] ?? "School Admin");
  const [query, setQuery] = useState("");

  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon={Lock}
        title="Super Admin only"
        hint="Only a Super Admin can view or edit the permission matrix."
      />
    );
  }

  const safeActiveRole = staffAndStudentRoles.includes(activeRole) ? activeRole : (staffAndStudentRoles[0] ?? "School Admin");
  const grants = (role: Exclude<Role, "Super Admin">): PermissionKey[] =>
    (state.rolePermissions[role] as PermissionKey[] | undefined) ?? DEFAULT_ROLE_PERMISSIONS[role] ?? [];

  const catalogue = state.permissionCatalogue.length > 0 ? state.permissionCatalogue : PERMISSIONS;

  // Groups come from the catalogue itself, so a group that only exists in the
  // database (for example "AI assistant") is still shown and editable here.
  const groups = Array.from(new Set(catalogue.map((p) => p.group)))
    .map((group) => {
      const items = catalogue.filter((p) => p.group === group).sort((a, b) => a.sort - b.sort);
      return { group, items, first: items[0]?.sort ?? 999 };
    })
    .filter((g) => g.items.length > 0)
    .sort((a, b) => a.first - b.first);

  const q = query.trim().toLowerCase();
  const guideFor = (role: string) => STAFF_ROLE_GUIDE.find((g) => g.role === role);
  const visibleRoles = staffAndStudentRoles.filter((role) => {
    if (!q) return true;
    const guide = guideFor(role);
    return (
      displayRole(role).toLowerCase().includes(q) ||
      (guide?.duty ?? "").toLowerCase().includes(q) ||
      (guide?.modules ?? []).some((m) => m.toLowerCase().includes(q))
    );
  });
  const activeGuide = guideFor(safeActiveRole);
  const activeGrants = grants(safeActiveRole);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Roles & Permissions"
        subtitle="Every switch takes effect immediately, enforced in the database as well as here."
      />

      <div className="grid gap-2 sm:grid-cols-4">
        {[
          { label: "Staff & student roles", value: String(staffAndStudentRoles.length), icon: Users },
          { label: "Permissions", value: String(catalogue.length), icon: KeyRound },
          { label: "Permission groups", value: String(groups.length), icon: ShieldCheck },
          { label: "Locked role", value: "Super Admin", icon: Lock },
        ].map((box) => (
          <div key={box.label} className={cn(panelClass, "flex items-center gap-3 p-3.5")}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
              <box.icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{box.value}</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{box.label}</p>
            </div>
          </div>
        ))}
      </div>

      <Reveal className={cn(panelClass, "p-4")}>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="relative min-w-0 flex-1 basis-full sm:min-w-[220px] sm:basis-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search roles by name, duty or screen"
              className="pl-9"
              aria-label="Search roles"
            />
          </div>
          <Badge variant="secondary" className="bg-emerald-50 text-emerald-800">
            <Lock className="mr-1 h-3 w-3" /> Super Admin always has every permission
          </Badge>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleRoles.length === 0 && (
            <div className="sm:col-span-2 xl:col-span-3">
              <EmptyState icon={Users} title="No roles match this search" hint="Try a role name or a duty keyword." />
            </div>
          )}
          {visibleRoles.map((role) => {
            const guide = guideFor(role);
            const count = grants(role).length;
            const isActive = safeActiveRole === role;
            return (
              <button
                key={role}
                type="button"
                onClick={() => setActiveRole(role)}
                aria-pressed={isActive}
                className={cn(
                  "flex h-full flex-col rounded-2xl border p-4 text-left transition-all",
                  isActive
                    ? "border-emerald-700 bg-emerald-50/70 ring-2 ring-emerald-700/20 shadow-sm"
                    : "border-emerald-900/10 bg-white hover:-translate-y-0.5 hover:border-emerald-700/30 hover:shadow-md",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-emerald-950">{displayRole(role)}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-600">
                      {guide?.duty || "Custom role from the live role list."}
                    </p>
                  </div>
                  <span className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold",
                    isActive ? "bg-emerald-800 text-white" : "bg-emerald-50 text-emerald-800",
                  )}>
                    {count} on
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(guide?.modules ?? []).slice(0, 3).map((m) => (
                    <span key={m} className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-emerald-900/10">
                      {m}
                    </span>
                  ))}
                </div>
                <span className={cn(
                  "mt-4 inline-flex items-center gap-1 text-xs font-bold",
                  isActive ? "text-emerald-800" : "text-emerald-700",
                )}>
                  {isActive ? <><CheckCircle2 className="h-3.5 w-3.5" /> Editing permissions</> : <>Edit permissions →</>}
                </span>
              </button>
            );
          })}
        </div>
      </Reveal>

      <Reveal delay={0.04} className={cn(panelClass, "overflow-hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">Permission switches</p>
            <h3 className="mt-0.5 text-lg font-bold text-emerald-950">{displayRole(safeActiveRole)}</h3>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
              {activeGuide?.duty || "Toggle the permissions this role can use."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-800 px-3 py-1 text-xs font-bold text-white">
              {activeGrants.length} of {catalogue.length} on
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => resetRolePermissions(safeActiveRole)}
              data-component-id={`roles-reset-${safeActiveRole.toLowerCase().replace(/\s+/g, "-")}`}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset defaults
            </Button>
          </div>
        </div>
        <div className="space-y-5 p-4 sm:p-5">
          {groups.map((g) => (
            <div key={g.group}>
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">{g.group}</p>
              <ul className="mt-2 grid gap-2 lg:grid-cols-2">
                {g.items.map((perm) => {
                  const checked = activeGrants.includes(perm.key as PermissionKey);
                  return (
                    <li
                      key={perm.key}
                      className={cn(
                        "flex items-start justify-between gap-3 rounded-xl border p-3 transition",
                        checked ? "border-emerald-700/20 bg-emerald-50/50" : "border-slate-200 bg-white",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800">{perm.label}</p>
                        <p className="mt-0.5 text-[11px] leading-5 text-slate-500">{perm.description}</p>
                        <code className="text-[10px] text-slate-400">{perm.key}</code>
                      </div>
                      <Switch
                        checked={checked}
                        onCheckedChange={(on) => setRolePermission(safeActiveRole, perm.key as PermissionKey, on)}
                        aria-label={`${safeActiveRole}: ${perm.key}`}
                        data-component-id={`perm-${perm.key}-${safeActiveRole.toLowerCase().replace(/\s+/g, "-")}`}
                        className="mt-1 shrink-0"
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {activeGuide && (
            <div className="grid gap-2 rounded-2xl bg-emerald-950 p-4 text-xs leading-5 text-white sm:grid-cols-2">
              <div>
                <p className="font-bold uppercase tracking-wide text-amber-300">Cannot do</p>
                <p className="mt-1 text-white/85">{activeGuide.limits}</p>
              </div>
              <div>
                <p className="font-bold uppercase tracking-wide text-amber-300">Portal screens</p>
                <p className="mt-1 text-white/85">{activeGuide.modules.join(" · ")}</p>
                <p className="mt-1 text-white/60">{activeGuide.accountsNote}</p>
              </div>
            </div>
          )}
        </div>
      </Reveal>

      <Reveal delay={0.06} className={cn(panelClass, "p-4")}>
        <SectionHeader
          title="What each role can do now"
          subtitle="The duty text is fixed. The permission list is read from the switches above, so the two always match."
        />
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {STAFF_ROLE_GUIDE.map((g) => (
            <button
              key={g.role}
              type="button"
              onClick={() => {
                const role = g.role as Exclude<Role, "Super Admin">;
                if (staffAndStudentRoles.includes(role)) setActiveRole(role);
              }}
              className="flex h-full flex-col rounded-2xl border border-emerald-900/10 bg-white p-4 text-left transition hover:border-emerald-700/30 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-emerald-950">{displayRole(g.role)}</p>
                <span className={cn(
                  "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                  safeActiveRole === g.role ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600",
                )}>
                  {grants(g.role as Exclude<Role, "Super Admin">).length} permissions
                </span>
              </div>
              <p className="mt-1 text-xs leading-5 text-slate-600">{g.duty}</p>
              <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-emerald-800">Can do now</p>
              {permissionLabelsFor(g.role as Role, state.rolePermissions).length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No permission is on for this role yet.</p>
              ) : (
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-5 text-slate-600">
                  {permissionLabelsFor(g.role as Role, state.rolePermissions).map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              <p className="mt-3 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-5 text-amber-900">
                <span className="font-semibold">Cannot do: </span>{g.limits}
              </p>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          Create one account per person in Staff and Students (People), picking the matching role. Each email can hold only one account. The switches above decide what the role can do; the boxes only describe the default.
        </p>
      </Reveal>
    </div>
  );
}
