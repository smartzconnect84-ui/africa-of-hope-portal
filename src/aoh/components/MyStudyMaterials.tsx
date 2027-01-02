import { useEffect, useMemo, useState } from "react";
import { BookOpen, Eye, GraduationCap, PlayCircle } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import {
  listStudyMaterials,
  materialUrl,
  type StudyMaterial,
} from "@/aoh/lib/studyMaterials";
import { trainingPlansApi } from "@/aoh/lib/trainingPlans";
import { Button } from "@/aoh/components/ui/button";
import { panelClass, SectionHeader, EmptyState } from "./Navigation";
import { isVideoFile } from "@/aoh/lib/storage";
import { useRealtimeRefresh } from "@/aoh/lib/useRealtimeRefresh";
import ResourcePreviewDialog from "./ResourcePreviewDialog";

export default function MyStudyMaterials() {
  const { currentUser, state } = useApp();
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [approvedProgramIds, setApprovedProgramIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<StudyMaterial | null>(null);
  const [liveTick, setLiveTick] = useState(0);
  const accessKey = currentUser ? `${currentUser.programIds.join(",")}:${currentUser.cohortIds.join(",")}` : "";

  useRealtimeRefresh(
    "study-materials",
    ["study_materials", ...(currentUser ? [{ table: "training_plans", filter: `student_id=eq.${currentUser.id}` }] : [])],
    () => setLiveTick((v) => v + 1),
    !!currentUser,
  );

  useEffect(() => {
    let active = true;
    if (!currentUser) { setLoading(false); return; }
    void Promise.all([
      listStudyMaterials({ publishedOnly: true }),
      trainingPlansApi.myPlans(currentUser.id),
    ]).then(([m, plans]) => {
      if (!active) return;
      setMaterials(m);
      setApprovedProgramIds([...new Set(plans.filter((plan) => plan.status === "approved").map((plan) => plan.program_id))]);
    }).catch((e) => { if (active) setError(e instanceof Error ? e.message : "Could not load study materials."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, accessKey, liveTick]);

  const myProgramIds = useMemo(() => new Set(approvedProgramIds), [approvedProgramIds]);

  const visible = useMemo(() => {
    return materials.filter((m) => {
      if (m.audience === "all") return myProgramIds.size > 0;
      if (!m.program_id || !myProgramIds.has(m.program_id)) return false;
      if (m.audience === "cohort" && m.cohort_id) {
        const cohort = state.cohorts.find((c) => c.id === m.cohort_id);
        if (!cohort?.studentIds?.includes(currentUser?.id ?? "")) return false;
      }
      return true;
    });
  }, [materials, myProgramIds, state.cohorts, currentUser?.id]);

  async function openMaterial(m: StudyMaterial) {
    if (!m.file_path) return;
    setPreview(m);
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SectionHeader title="My study materials" subtitle="Lesson notes, manuals, modules and study materials for your self-paced or cohort learning." />
      {error && <div role="alert" className="text-sm text-rose-700">{error}</div>}

      {/* Self-paced enrollment is created automatically when an admin approves a training plan. */}
      <section className={panelClass + " p-4 sm:p-6"}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">Self-paced learning plan</h3>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              Self-paced enrolment and your study schedule are managed through My Training Plan. Submit your plan for administrative approval before starting any course or learning material.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => window.dispatchEvent(new CustomEvent("aoh-open-view", { detail: "training-plans" }))}
          >
            <GraduationCap className="mr-1 h-4 w-4" /> Open My Training Plan
          </Button>
        </div>
      </section>

      {/* Materials */}
      <section className={panelClass + " p-4 sm:p-6"}>
        <h3 className="font-semibold text-slate-900">Study materials</h3>
        {loading ? <p className="mt-4 text-sm text-slate-600">Loading…</p> : visible.length === 0 ? (
          <div className="mt-4"><EmptyState icon={BookOpen} title="No study materials yet" hint="Approved lesson notes, manuals and modules will appear here after your training plan is approved." /></div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {visible.map((m) => (
              <div key={m.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                <BookOpen className="h-5 w-5 shrink-0 text-emerald-700" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{m.title}</p>
                  <p className="text-xs text-slate-500">{m.material_type} · {m.audience}</p>
                </div>
                {m.file_path && (
                  <Button size="icon" variant="ghost" aria-label={`Preview ${m.title}`} onClick={() => void openMaterial(m)}>
                    {isVideoFile(m.file_path) || isVideoFile(m.file_url ?? "") ? <PlayCircle /> : <Eye />}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <ResourcePreviewDialog
        open={!!preview}
        onOpenChange={(open) => { if (!open) setPreview(null); }}
        title={preview?.title ?? "Resource"}
        description={preview?.description ?? undefined}
        fileName={preview?.file_path ?? preview?.file_url ?? undefined}
        loadUrl={preview?.file_path ? () => materialUrl(preview.file_path!) : null}
      />
    </div>
  );
}
