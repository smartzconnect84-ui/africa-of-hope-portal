import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, ListChecks, Loader2, Plus, Trash2 } from "lucide-react";
import { academicApi, type AssignmentRubric, type RubricCriterion } from "@/aoh/lib/academics";
import type { Assignment } from "@/aoh/types";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";

const newCriterion = (index: number): RubricCriterion => ({
  id: `crit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  name: index === 0 ? "Overall quality" : "",
  description: "",
  max_points: 10,
});

/** Staff grading rubric editor for one assignment. */
export default function RubricDialog({
  assignment,
  rubric,
  createdBy,
  onClose,
  onSaved,
}: {
  assignment: Assignment;
  rubric: AssignmentRubric | null;
  createdBy?: string;
  onClose: () => void;
  onSaved: (rubric: AssignmentRubric | null) => void;
}) {
  const [title, setTitle] = useState(rubric?.title ?? "Grading rubric");
  const [description, setDescription] = useState(rubric?.description ?? "");
  const [criteria, setCriteria] = useState<RubricCriterion[]>(() =>
    rubric?.criteria?.length
      ? rubric.criteria.map((c) => ({ ...c, description: c.description ?? "", max_points: Number(c.max_points) || 0 }))
      : [newCriterion(0)],
  );
  const [saving, setSaving] = useState(false);

  const total = criteria.reduce((sum, c) => sum + (Number(c.max_points) || 0), 0);

  const update = (id: string, patch: Partial<RubricCriterion>) =>
    setCriteria((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const save = async () => {
    if (saving) return;
    if (!title.trim()) { toast.error("Enter a rubric title."); return; }
    if (criteria.length === 0) { toast.error("Add at least one criterion."); return; }
    if (criteria.some((c) => !c.name.trim())) { toast.error("Give every criterion a name."); return; }
    if (criteria.some((c) => !(Number(c.max_points) > 0))) { toast.error("Every criterion needs points greater than zero."); return; }
    setSaving(true);
    try {
      const saved = await academicApi.saveAssignmentRubric(
        assignment.id,
        title.trim(),
        description.trim(),
        criteria.map((c) => ({ id: c.id, name: c.name.trim(), description: (c.description ?? "").trim(), max_points: Math.min(1000, Number(c.max_points) || 0) })),
        createdBy,
      );
      toast.success("Rubric saved.");
      onSaved(saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the rubric.");
    } finally { setSaving(false); }
  };

  const removeRubric = async () => {
    if (!rubric || saving) return;
    if (!window.confirm("Delete this rubric? Grades already saved keep their recorded marks.")) return;
    setSaving(true);
    try {
      await academicApi.deleteAssignmentRubric(rubric.id);
      toast.success("Rubric deleted.");
      onSaved(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the rubric.");
    } finally { setSaving(false); }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-[min(44rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Rubric: {assignment.title}</DialogTitle>
          <DialogDescription>
            Criteria let markers score each part of the work. The criterion scores are saved with the grade and shown to the student.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="rub-title">Rubric title</Label>
              <Input id="rub-title" className="mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            </div>
            <div>
              <Label htmlFor="rub-desc">Description (optional)</Label>
              <Input id="rub-desc" className="mt-1" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />
            </div>
          </div>

          <div className="space-y-3">
            {criteria.map((criterion, index) => (
              <div key={criterion.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-emerald-800">Criterion {index + 1}</span>
                  <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0 text-rose-600" aria-label={`Remove criterion ${index + 1}`} disabled={criteria.length <= 1} onClick={() => setCriteria((prev) => prev.filter((x) => x.id !== criterion.id))}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_120px]">
                  <div>
                    <Label htmlFor={`crit-name-${criterion.id}`}>Name</Label>
                    <Input id={`crit-name-${criterion.id}`} className="mt-1 bg-white" value={criterion.name} onChange={(e) => update(criterion.id, { name: e.target.value })} placeholder="e.g. Content accuracy" />
                  </div>
                  <div>
                    <Label htmlFor={`crit-pts-${criterion.id}`}>Points</Label>
                    <Input id={`crit-pts-${criterion.id}`} className="mt-1 bg-white" type="number" min={1} max={1000} value={criterion.max_points} onChange={(e) => update(criterion.id, { max_points: Number(e.target.value) || 0 })} />
                  </div>
                </div>
                <div className="mt-2">
                  <Label htmlFor={`crit-desc-${criterion.id}`}>What success looks like (optional)</Label>
                  <Textarea id={`crit-desc-${criterion.id}`} className="mt-1 bg-white" rows={2} value={criterion.description ?? ""} onChange={(e) => update(criterion.id, { description: e.target.value })} placeholder="Describe the expectation for full points." />
                </div>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => setCriteria((prev) => [...prev, newCriterion(prev.length)])}>
              <Plus className="mr-1 h-4 w-4" /> Add criterion
            </Button>
          </div>

          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            <ListChecks className="mr-1 inline h-3.5 w-3.5" /> Criteria total <strong>{total} points</strong>. The assignment is marked out of {assignment.maxMarks}.
          </p>
        </div>

        <DialogFooter>
          {rubric && (
            <Button type="button" variant="ghost" className="mr-auto text-rose-600 hover:bg-rose-50" onClick={() => void removeRubric()} disabled={saving}>Delete rubric</Button>
          )}
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => void save()} disabled={saving}>
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />} Save rubric
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
