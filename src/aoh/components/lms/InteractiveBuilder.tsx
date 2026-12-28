import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import {
  INTERACTIVE_TYPE_META,
  cleanActivity,
  defaultActivity,
  emptyItem,
  interactiveId,
  isScoredType,
  validateActivity,
  type InteractiveActivity,
  type InteractiveActivityType,
  type InteractiveItem,
} from "@/aoh/lib/interactive";
import { cn } from "@/aoh/lib/utils";

const TYPE_ORDER: InteractiveActivityType[] = [
  "knowledge_check", "true_false", "fill_blank", "matching", "drag_order", "flashcards", "presentation", "self_assessment",
];

/** Modal builder for native interactive activities stored on a training material. */
export default function InteractiveBuilder({
  open,
  onOpenChange,
  initial,
  saving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: InteractiveActivity | null;
  saving?: boolean;
  onSave: (activity: InteractiveActivity) => Promise<void> | void;
}) {
  const [activity, setActivity] = useState<InteractiveActivity>(() => initial ?? defaultActivity("knowledge_check"));
  const [problems, setProblems] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setActivity(initial ? cleanActivity(initial) : defaultActivity("knowledge_check"));
    setProblems([]);
    setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  const type = activity.activity_type;
  const meta = INTERACTIVE_TYPE_META[type];
  const scored = isScoredType(type);

  const changeType = (next: InteractiveActivityType) => {
    if (next === type) return;
    if (activity.items.length > 0 && !window.confirm("Changing the activity type replaces the current items with a new starter set. Continue?")) return;
    setActivity(defaultActivity(next));
    setProblems([]);
    setTouched(false);
  };

  const patchActivity = (patch: Partial<InteractiveActivity>) => setActivity((prev) => ({ ...prev, ...patch }));

  const updateItem = (index: number, patch: Partial<InteractiveItem>) => {
    setActivity((prev) => ({ ...prev, items: prev.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) }));
  };

  const addItem = () => setActivity((prev) => ({ ...prev, items: [...prev.items, emptyItem(prev.activity_type)] }));

  const removeItem = (index: number) => setActivity((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));

  const moveItem = (index: number, delta: number) => {
    setActivity((prev) => {
      const next = [...prev.items];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, items: next };
    });
  };

  const submit = async () => {
    setTouched(true);
    const cleaned = cleanActivity(activity);
    const issues = validateActivity(cleaned);
    setProblems(issues);
    if (issues.length) return;
    await onSave(cleaned);
  };

  const renderItemEditor = (item: InteractiveItem, index: number) => {
    const n = index + 1;
    return (
      <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-emerald-800">
            {type === "flashcards" ? "Card" : type === "presentation" ? "Slide" : type === "self_assessment" ? "Statement" : type === "matching" ? "Matching set" : type === "drag_order" ? "Ordering task" : "Question"} {n}
          </span>
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={index === 0} onClick={() => moveItem(index, -1)}>Up</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={index === activity.items.length - 1} onClick={() => moveItem(index, 1)}>Down</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 w-7 p-0 text-rose-600" aria-label={`Remove item ${n}`} disabled={activity.items.length <= 1} onClick={() => removeItem(index)}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        </div>

        {type === "knowledge_check" && (
          <div className="space-y-2">
            <div>
              <Label htmlFor={`iq-${item.id}`}>Question</Label>
              <Textarea id={`iq-${item.id}`} className="mt-1 bg-white" rows={2} value={item.prompt ?? ""} onChange={(e) => updateItem(index, { prompt: e.target.value })} placeholder="What do you want to ask?" />
            </div>
            <div className="flex items-center gap-2">
              <input id={`im-${item.id}`} type="checkbox" checked={Boolean(item.multiple)} onChange={(e) => updateItem(index, { multiple: e.target.checked, correct: e.target.checked ? item.correct ?? [] : (item.correct ?? []).slice(0, 1) })} />
              <Label htmlFor={`im-${item.id}`} className="text-xs font-normal">Allow more than one correct answer</Label>
            </div>
            <div className="space-y-1.5">
              <Label>Answer options <span className="font-normal text-slate-400">(tick the correct one{item.multiple ? "s" : ""})</span></Label>
              {(item.options ?? []).map((option) => {
                const correct = (item.correct ?? []).includes(option.id);
                return (
                  <div key={option.id} className="flex items-center gap-2">
                    <input
                      type={item.multiple ? "checkbox" : "radio"}
                      name={`correct-${item.id}`}
                      aria-label="Correct answer"
                      checked={correct}
                      onChange={() => {
                        const current = item.correct ?? [];
                        if (item.multiple) updateItem(index, { correct: correct ? current.filter((c) => c !== option.id) : [...current, option.id] });
                        else updateItem(index, { correct: [option.id] });
                      }}
                    />
                    <Input
                      className="bg-white"
                      value={option.text}
                      placeholder="Option text"
                      onChange={(e) => updateItem(index, { options: (item.options ?? []).map((o) => (o.id === option.id ? { ...o, text: e.target.value } : o)) })}
                    />
                    <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0 text-rose-600" aria-label="Remove option" disabled={(item.options ?? []).length <= 2} onClick={() => updateItem(index, { options: (item.options ?? []).filter((o) => o.id !== option.id), correct: (item.correct ?? []).filter((c) => c !== option.id) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                );
              })}
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => updateItem(index, { options: [...(item.options ?? []), { id: interactiveId("opt"), text: "" }] })}><Plus className="mr-1 h-3.5 w-3.5" /> Add option</Button>
            </div>
            <div>
              <Label htmlFor={`ie-${item.id}`}>Explanation shown after answering (optional)</Label>
              <Input id={`ie-${item.id}`} className="mt-1 bg-white" value={item.explanation ?? ""} onChange={(e) => updateItem(index, { explanation: e.target.value })} />
            </div>
          </div>
        )}

        {type === "true_false" && (
          <div className="space-y-2">
            <div>
              <Label htmlFor={`tf-${item.id}`}>Statement</Label>
              <Textarea id={`tf-${item.id}`} className="mt-1 bg-white" rows={2} value={item.prompt ?? ""} onChange={(e) => updateItem(index, { prompt: e.target.value })} />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <Label htmlFor={`tfa-${item.id}`}>Correct answer</Label>
                <select id={`tfa-${item.id}`} className="mt-1 block h-10 rounded-md border border-slate-200 bg-white px-3 text-sm" value={item.answer ? "true" : "false"} onChange={(e) => updateItem(index, { answer: e.target.value === "true" })}>
                  <option value="true">True</option>
                  <option value="false">False</option>
                </select>
              </div>
              <div className="min-w-[200px] flex-1">
                <Label htmlFor={`tfe-${item.id}`}>Explanation (optional)</Label>
                <Input id={`tfe-${item.id}`} className="mt-1 bg-white" value={item.explanation ?? ""} onChange={(e) => updateItem(index, { explanation: e.target.value })} />
              </div>
            </div>
          </div>
        )}

        {type === "fill_blank" && (
          <div className="space-y-2">
            <div>
              <Label htmlFor={`fb-${item.id}`}>Sentence (use ___ for the blank)</Label>
              <Textarea id={`fb-${item.id}`} className="mt-1 bg-white" rows={2} value={item.prompt ?? ""} onChange={(e) => updateItem(index, { prompt: e.target.value })} placeholder="The capital of Liberia is ___." />
            </div>
            <div>
              <Label htmlFor={`fba-${item.id}`}>Accepted answers <span className="font-normal text-slate-400">(separate alternatives with |)</span></Label>
              <Input id={`fba-${item.id}`} className="mt-1 bg-white" value={(item.answers ?? []).join(" | ")} onChange={(e) => updateItem(index, { answers: e.target.value.split("|").map((a) => a.trim()).filter(Boolean) })} placeholder="Monrovia" />
            </div>
            <div>
              <Label htmlFor={`fbe-${item.id}`}>Explanation (optional)</Label>
              <Input id={`fbe-${item.id}`} className="mt-1 bg-white" value={item.explanation ?? ""} onChange={(e) => updateItem(index, { explanation: e.target.value })} />
            </div>
          </div>
        )}

        {type === "matching" && (
          <div className="space-y-2">
            <div>
              <Label htmlFor={`mp-${item.id}`}>Instruction (optional)</Label>
              <Input id={`mp-${item.id}`} className="mt-1 bg-white" value={item.prompt ?? ""} onChange={(e) => updateItem(index, { prompt: e.target.value })} placeholder="Match each term to its meaning" />
            </div>
            {(item.pairs ?? []).map((pair) => (
              <div key={pair.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Input className="bg-white" placeholder="Left item" value={pair.left} onChange={(e) => updateItem(index, { pairs: (item.pairs ?? []).map((p) => (p.id === pair.id ? { ...p, left: e.target.value } : p)) })} />
                <Input className="bg-white" placeholder="Matching right item" value={pair.right} onChange={(e) => updateItem(index, { pairs: (item.pairs ?? []).map((p) => (p.id === pair.id ? { ...p, right: e.target.value } : p)) })} />
                <Button type="button" size="sm" variant="ghost" className="h-10 w-10 p-0 text-rose-600" aria-label="Remove pair" disabled={(item.pairs ?? []).length <= 2} onClick={() => updateItem(index, { pairs: (item.pairs ?? []).filter((p) => p.id !== pair.id) })}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => updateItem(index, { pairs: [...(item.pairs ?? []), { id: interactiveId("pair"), left: "", right: "" }] })}><Plus className="mr-1 h-3.5 w-3.5" /> Add pair</Button>
          </div>
        )}

        {type === "drag_order" && (
          <div className="space-y-2">
            <div>
              <Label htmlFor={`do-${item.id}`}>Instruction (optional)</Label>
              <Input id={`do-${item.id}`} className="mt-1 bg-white" value={item.prompt ?? ""} onChange={(e) => updateItem(index, { prompt: e.target.value })} placeholder="Put the steps in the correct order" />
            </div>
            <p className="text-[11px] text-slate-500">List the steps in the correct order. Students see them shuffled.</p>
            {(item.steps ?? []).map((step, i) => (
              <div key={`${item.id}-step-${i}`} className="flex items-center gap-2">
                <span className="w-5 text-xs font-bold text-slate-400">{i + 1}.</span>
                <Input className="bg-white" value={step} placeholder={`Step ${i + 1}`} onChange={(e) => updateItem(index, { steps: (item.steps ?? []).map((s, si) => (si === i ? e.target.value : s)) })} />
                <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0 text-rose-600" aria-label="Remove step" disabled={(item.steps ?? []).length <= 2} onClick={() => updateItem(index, { steps: (item.steps ?? []).filter((_, si) => si !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => updateItem(index, { steps: [...(item.steps ?? []), ""] })}><Plus className="mr-1 h-3.5 w-3.5" /> Add step</Button>
          </div>
        )}

        {type === "flashcards" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <Label htmlFor={`fc-${item.id}-f`}>Front</Label>
              <Textarea id={`fc-${item.id}-f`} className="mt-1 bg-white" rows={2} value={item.front ?? ""} onChange={(e) => updateItem(index, { front: e.target.value })} />
            </div>
            <div>
              <Label htmlFor={`fc-${item.id}-b`}>Back</Label>
              <Textarea id={`fc-${item.id}-b`} className="mt-1 bg-white" rows={2} value={item.back ?? ""} onChange={(e) => updateItem(index, { back: e.target.value })} />
            </div>
          </div>
        )}

        {type === "presentation" && (
          <div className="space-y-2">
            <div>
              <Label htmlFor={`pr-${item.id}-t`}>Slide title</Label>
              <Input id={`pr-${item.id}-t`} className="mt-1 bg-white" value={item.title ?? ""} onChange={(e) => updateItem(index, { title: e.target.value })} />
            </div>
            <div>
              <Label htmlFor={`pr-${item.id}-b`}>Slide text</Label>
              <Textarea id={`pr-${item.id}-b`} className="mt-1 bg-white" rows={3} value={item.body ?? ""} onChange={(e) => updateItem(index, { body: e.target.value })} />
            </div>
            <div>
              <Label htmlFor={`pr-${item.id}-i`}>Image URL (optional, https://)</Label>
              <Input id={`pr-${item.id}-i`} className="mt-1 bg-white" value={item.image_url ?? ""} onChange={(e) => updateItem(index, { image_url: e.target.value })} placeholder="https://…" />
            </div>
          </div>
        )}

        {type === "self_assessment" && (
          <div>
            <Label htmlFor={`sa-${item.id}`}>Statement for the student to rate</Label>
            <Input id={`sa-${item.id}`} className="mt-1 bg-white" value={item.prompt ?? ""} onChange={(e) => updateItem(index, { prompt: e.target.value })} placeholder="I can explain the marketing funnel." />
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-[min(46rem,calc(100%-1.5rem))] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit interactive activity" : "New interactive activity"}</DialogTitle>
          <DialogDescription>
            Build an activity students complete inside the lesson. {meta.description}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="ia-type">Activity type</Label>
            <div className="mt-1 grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="Activity type">
              {TYPE_ORDER.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={type === option}
                  onClick={() => changeType(option)}
                  className={cn(
                    "rounded-xl border px-2 py-2 text-left text-[11px] font-semibold transition",
                    type === option ? "border-emerald-500 bg-emerald-50 text-emerald-900 shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300",
                  )}
                >
                  {INTERACTIVE_TYPE_META[option].label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ia-title">Activity title (optional)</Label>
              <Input id="ia-title" className="mt-1" value={activity.title ?? ""} onChange={(e) => patchActivity({ title: e.target.value })} placeholder={meta.label} />
            </div>
            {scored && (
              <div>
                <Label htmlFor="ia-pass">Pass mark (%)</Label>
                <Input id="ia-pass" className="mt-1" type="number" min={0} max={100} value={activity.passing_score ?? 60} onChange={(e) => patchActivity({ passing_score: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
              </div>
            )}
          </div>
          <div>
            <Label htmlFor="ia-instructions">Instructions for students (optional)</Label>
            <Textarea id="ia-instructions" className="mt-1" rows={2} value={activity.instructions ?? ""} onChange={(e) => patchActivity({ instructions: e.target.value })} placeholder="Read each question and choose the best answer." />
          </div>

          <div className="space-y-3">
            {activity.items.map((item, index) => renderItemEditor(item, index))}
            <Button type="button" variant="outline" size="sm" onClick={addItem}>
              <Plus className="mr-1 h-4 w-4" /> Add {type === "flashcards" ? "card" : type === "presentation" ? "slide" : type === "self_assessment" ? "statement" : type === "matching" ? "matching set" : type === "drag_order" ? "ordering task" : "question"}
            </Button>
          </div>

          {touched && problems.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="flex items-center gap-1.5 font-bold"><AlertCircle className="h-4 w-4" /> Fix these before saving:</p>
              <ul className="mt-1 list-disc pl-5">
                {problems.map((problem) => <li key={problem}>{problem}</li>)}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={saving} onClick={() => void submit()}>
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />} Save activity
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
