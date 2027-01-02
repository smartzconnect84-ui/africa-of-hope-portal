import { useEffect, useState } from "react";
import { displayRole } from "@/aoh/lib/roleDisplay";
import { ArrowRight, Users } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import type { WebsiteSettings } from "@/aoh/types";
import { ScrollReveal } from "./motion";
import ExpandableImage, { PageHeroImage } from "./PageImage";
import { publicPageImage } from "@/aoh/lib/publicPages";

type Member = WebsiteSettings["team"]["members"][number];

/** Ranked department order on the Team page. Members keep their saved order inside each department. */
export const TEAM_DEPARTMENT_ORDER = [
  "Executive Leadership",
  "Board & Advisory",
  "Operations & Programmes",
  "Administration",
  "Faculty & Instructors",
] as const;

const OTHER_DEPARTMENT = "Other Team Members";

function departmentOf(member: Member): string {
  return (member.department ?? "").trim() || OTHER_DEPARTMENT;
}

function departmentRank(name: string): number {
  const index = (TEAM_DEPARTMENT_ORDER as readonly string[]).indexOf(name);
  return index < 0 ? TEAM_DEPARTMENT_ORDER.length : index;
}

/** Groups team members by department in ranked order. Saved order inside a group is the rank. */
export function groupTeamByDepartment(members: Member[]): { department: string; members: Member[] }[] {
  const groups = new Map<string, Member[]>();
  for (const member of members) {
    const department = departmentOf(member);
    const list = groups.get(department);
    if (list) list.push(member);
    else groups.set(department, [member]);
  }
  return [...groups.entries()]
    .sort((a, b) => departmentRank(a[0]) - departmentRank(b[0]) || a[0].localeCompare(b[0]))
    .map(([department, list]) => ({ department, members: list }));
}

function TeamPortrait({ member }: { member: Member; featured?: boolean }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [member.image]);
  return <div className="overflow-hidden">
    {member.image && !broken ? <ExpandableImage src={member.image} alt={member.name} className="block w-full" imgClassName="aoh-photo w-full" /> :
      <div role="img" aria-label={`Portrait unavailable for ${member.name}`} className="flex aspect-[3/4] flex-col items-center justify-center gap-3 bg-emerald-50 p-8 text-emerald-800"><Users className="h-12 w-12" aria-hidden="true" /><span className="text-sm">Portrait unavailable</span></div>}
  </div>;
}

function MemberCard({ member, featured }: { member: Member; featured: boolean }) {
  return (
    <article className={`aoh-card min-w-0 overflow-hidden rounded-2xl bg-white ${featured ? "grid md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" : "flex h-full flex-col"}`}>
      <TeamPortrait member={member} featured={featured} />
      <div className={`min-w-0 ${featured ? "flex flex-col justify-center p-6 sm:p-10" : "flex-1 p-6"}`}>
        <h2 className={`break-words font-bold text-emerald-950 ${featured ? "text-2xl sm:text-3xl" : "text-xl"}`}>{member.name}</h2>
        {member.role && <p className="mt-3 break-words text-sm font-bold uppercase tracking-wider text-emerald-700">{displayRole(member.role)}</p>}
        {member.bio && <p className="mt-5 whitespace-pre-line break-words text-base leading-8 text-black">{member.bio}</p>}
      </div>
    </article>
  );
}

/** Shared by the homepage and full page, both reading the published CMS model.
 * Homepage: shows the first (featured) profile with a View more toggle for the rest.
 * Team page: grouped by department in ranked order. */
export function TeamProfiles({ team, grouped = false }: { team: WebsiteSettings["team"]; grouped?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const members = team.members.filter((member) => member.name.trim());
  if (!members.length) return <p className="mt-8 rounded-2xl border border-dashed border-emerald-900/20 bg-white p-8 text-center text-slate-600">Team profiles will be published here when available.</p>;

  if (grouped) {
    const groups = groupTeamByDepartment(members);
    return (
      <div className="mt-8 space-y-10">
        {groups.map((group) => (
          <section key={group.department} aria-label={group.department}>
            <div className="flex flex-wrap items-center gap-3 border-b border-emerald-900/10 pb-2">
              <h2 className="text-xl font-bold tracking-tight text-emerald-950 sm:text-2xl">{group.department}</h2>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">{group.members.length}</span>
            </div>
            <div className="mt-5 grid min-w-0 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {group.members.map((member) => (
                <ScrollReveal key={member.id} className="h-full">
                  <MemberCard member={member} featured={false} />
                </ScrollReveal>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const ordered = groupTeamByDepartment(members).flatMap((group) => group.members);
  const visible = expanded ? ordered : ordered.slice(0, 1);
  const remaining = ordered.length - visible.length;
  return (
    <div>
      <div className="mt-8 grid min-w-0 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((member, index) => {
          const featured = index === 0 && !expanded;
          return (
            <ScrollReveal key={member.id} className={featured ? "sm:col-span-2 lg:col-span-3" : "h-full"}>
              <MemberCard member={member} featured={featured} />
            </ScrollReveal>
          );
        })}
      </div>
      {(remaining > 0 || expanded) && (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-800/20 bg-white px-5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50"
          >
            {expanded ? "Show less" : `View more team (${remaining} more)`}
          </button>
        </div>
      )}
    </div>
  );
}

export default function TeamPage() {
  const { state } = useApp();
  const team = state.websiteSettings.team;
  return <div className="bg-[#f6f8f7]">
    <section className="bg-emerald-950 px-4 py-14 text-white sm:py-20">
      <ScrollReveal className="mx-auto max-w-6xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">People behind the mission</p>
        {team.description && <p className="mt-5 max-w-2xl whitespace-pre-line text-base leading-8 text-emerald-100">{team.description}</p>}
      </ScrollReveal>
    </section>
    <PageHeroImage src={publicPageImage(state.websiteSettings, "team")} alt="Our team" />
    <section aria-label="Public team profiles" className="mx-auto max-w-6xl px-4 pb-6 pt-2 sm:pb-8 sm:pt-3">
      {team.enabled ? <TeamProfiles team={team} grouped /> : <p className="mt-8 rounded-2xl bg-white p-8 text-center text-slate-600">Team profiles are not currently published.</p>}
      <a href="/about" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white transition hover:bg-emerald-900">About AFRICA OF HOPE <ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
    </section>
  </div>;
}
