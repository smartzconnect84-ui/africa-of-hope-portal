import { STAFF_ROLE_GUIDE } from "@/aoh/data/staffRoles";
import { displayRole } from "@/aoh/lib/roleDisplay";
import { Fragment, useState } from "react";
import { ShieldCheck, RotateCcw, Lock } from "lucide-react";
import { useApp } from "../context/AppContext";
import { usePermissions } from "../hooks/usePermission";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, permissionLabelsFor, roleListFrom, type PermissionKey } from "../lib/permissions";
import type { Role } from "../types";
import { Badge } from "@/aoh/components/ui/badge";
import { Button } from "@/aoh/components/ui/button";
import { Switch } from "@/aoh/components/ui/switch";
import { EmptyState, Reveal, SectionHeader, panelClass } from "./Navigation";
import { cn } from "@/aoh/lib/utils";

/**
 * Super Admin's matrix screen. Rows are permissions grouped by `grp`,
 * columns are roles. The Super Admin column is always on and locked.
 * Each switch upserts/deletes a single `role_permissions` row via
 * AppContext (optimistic update + rollback + toast handled there).
 *
 * On phones the wide matrix does not fit, so the same switches render one
 * role at a time in a normal vertical list. Nothing is hidden and the whole
 * list scrolls with the page.
 */
export default function RolesPermissions() {
  const { state, setRolePermission, resetRolePermissions } = useApp();
  const { isSuperAdmin } = usePermissions();
  const staffAndStudentRoles = roleListFrom(state.roles).filter((r) => r !== "Super Admin") as Exclude<Role, "Super Admin">[];
  const [mobileRole, setMobileRole] = useState<Exclude<Role, "Super Admin">>("School Admin");

  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon={Lock}
        title="Super Admin only"
        hint="Only a Super Admin can view or edit the permission matrix."
      />
    );
  }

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

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Roles & Permissions"
        subtitle="Every switch takes effect immediately, enforced in the database as well as here."
      />

      {/* Phones: one role per list, all permissions visible from top to bottom. */}
      <Reveal className={cn(panelClass, "p-4 md:hidden")}>
        <SectionHeader
          title="Edit one role"
          subtitle="Pick a role, then scroll the list and turn permissions on or off."
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {staffAndStudentRoles.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setMobileRole(role)}
              aria-pressed={mobileRole === role}
              className={cn(
                "min-h-9 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                mobileRole === role
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-900",
              )}
            >
              {displayRole(role)}
            </button>
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Editing <span className="font-semibold text-slate-800">{displayRole(mobileRole)}</span>.{" "}
          {grants(mobileRole).length} permission{grants(mobileRole).length === 1 ? "" : "s"} on.
        </p>
        <div className="mt-4 space-y-5">
          {groups.map((g) => (
            <div key={g.group}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">{g.group}</p>
              <ul className="mt-1 divide-y divide-slate-100">
                {g.items.map((perm) => (
                  <li key={perm.key} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">{perm.label}</p>
                      <p className="text-[11px] text-slate-500">{perm.description}</p>
                      <code className="text-[10px] text-slate-400">{perm.key}</code>
                    </div>
                    <Switch
                      checked={grants(mobileRole).includes(perm.key as PermissionKey)}
                      onCheckedChange={(on) => setRolePermission(mobileRole, perm.key as PermissionKey, on)}
                      aria-label={`${mobileRole}: ${perm.key}`}
                      data-component-id={`perm-mobile-${perm.key}-${mobileRole.toLowerCase().replace(/\s+/g, "-")}`}
                      className="mt-1 shrink-0"
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Reveal>

      <Reveal className={cn(panelClass, "hidden overflow-hidden md:block")}>
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-700" />
          <span>
            Super Admin always has every permission.{" "}
            <Badge variant="secondary" className="ml-1 bg-emerald-50 text-emerald-800">
              Always on
            </Badge>{" "}
            marks that locked column.
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px]">
            <thead className="border-b border-slate-100 bg-slate-50/70">
              <tr>
                <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Permission
                </th>
                <th className="px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    Super Admin
                    <Lock className="h-3 w-3" />
                  </span>
                </th>
                {staffAndStudentRoles.map((role) => (
                  <th
                    key={role}
                    className="px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {displayRole(role)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.group}>
                  <tr className="bg-slate-50/40">
                    <td
                      colSpan={2 + staffAndStudentRoles.length}
                      className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800"
                    >
                      {g.group}
                    </td>
                  </tr>
                  {g.items.map((perm) => (
                    <tr key={perm.key} className="border-b border-slate-50 last:border-0 hover:bg-emerald-50/30">
                      <td className="px-3 py-2.5">
                        <p className="text-sm font-medium text-slate-800">{perm.label}</p>
                        <p className="text-[11px] text-slate-500">{perm.description}</p>
                        <code className="text-[10px] text-slate-400">{perm.key}</code>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <Switch checked disabled aria-label={`Super Admin: ${perm.key} (always on)`} />
                      </td>
                      {staffAndStudentRoles.map((role) => {
                        const checked = grants(role).includes(perm.key as PermissionKey);
                        return (
                          <td key={role} className="px-3 py-2.5 text-center">
                            <Switch
                              checked={checked}
                              onCheckedChange={(on) => setRolePermission(role, perm.key as PermissionKey, on)}
                              aria-label={`${role}: ${perm.key}`}
                              data-component-id={`perm-${perm.key}-${role.toLowerCase().replace(/\s+/g, "-")}`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>

      <Reveal delay={0.05} className={cn(panelClass, "p-4")}>
        <SectionHeader title="What each staff role does" subtitle="Share this with the team when creating accounts. The duty text is fixed; the permission list is read from the switches above, so the two always match." />
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {[
            { label: "Staff roles", value: String(STAFF_ROLE_GUIDE.length) },
            { label: "Permissions", value: String(catalogue.length) },
            { label: "Permission groups", value: String(groups.length) },
          ].map((box) => (
            <div key={box.label} className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2">
              <p className="text-lg font-semibold text-emerald-900">{box.value}</p>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">{box.label}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {STAFF_ROLE_GUIDE.map((g) => (
            <div key={g.role} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-800">{displayRole(g.role)}</p>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {grants(g.role as Exclude<Role, "Super Admin">).length} permissions
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{g.duty}</p>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Can do now</p>
              {permissionLabelsFor(g.role as Role, state.rolePermissions).length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">No permission is on for this role yet.</p>
              ) : (
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-600">
                  {permissionLabelsFor(g.role as Role, state.rolePermissions).map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                <span className="font-semibold">Cannot do: </span>{g.limits}
              </p>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">Portal screens</p>
              <p className="mt-0.5 text-xs text-slate-600">{g.modules.join(" · ")}</p>
              <p className="mt-2 text-[11px] text-slate-500">{g.accountsNote}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">Create one account per person in Staff and Students (People), picking the matching role. Each email can hold only one account. The switches above decide what the role can do; the boxes only describe the default.</p>
      </Reveal>

      <Reveal delay={0.08} className={cn(panelClass, "p-4")}>
        <SectionHeader title="Reset a role" subtitle="Discard every custom grant and restore the default matrix for one role." />
        <div className="mt-3 flex flex-wrap gap-2">
          {staffAndStudentRoles.map((role) => (
            <Button
              key={role}
              variant="outline"
              size="sm"
              className="h-auto min-h-9 max-w-full justify-start whitespace-normal break-words py-1.5 text-left leading-tight"
              onClick={() => resetRolePermissions(role)}
              data-component-id={`roles-reset-${role.toLowerCase().replace(/\s+/g, "-")}`}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset {displayRole(role)}
            </Button>
          ))}
        </div>
      </Reveal>
    </div>
  );
}
