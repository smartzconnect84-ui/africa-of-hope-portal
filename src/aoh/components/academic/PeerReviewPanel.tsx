import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, ChevronDown, Eye, Loader2, MessageSquareHeart, Send, Star } from "lucide-react";
import { academicApi, type PeerReviewTask } from "@/aoh/lib/academics";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

interface ReceivedReview {
  id: string;
  assignmentTitle: string;
  score: number | null;
  feedback: string;
  submittedAt: string | null;
}

interface Draft {
  score: string;
  feedback: string;
  rubric: Record<string, string>;
}

/** Student peer-review workspace: complete assigned reviews and read feedback received from classmates. */
export default function PeerReviewPanel({
  tasks,
  received,
  onPreviewAttachment,
  onSubmitted,
  className,
}: {
  tasks: PeerReviewTask[];
  received: ReceivedReview[];
  onPreviewAttachment?: (path: string, title?: string) => void;
  onSubmitted: () => Promise<void> | void;
  className?: string;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busyId, setBusyId] = useState("");
  const [openId, setOpenId] = useState<string | null>(tasks.find((t) => t.status === "pending")?.id ?? null);

  const pending = tasks.filter((t) => t.status === "pending");
  const completed = tasks.filter((t) => t.status === "submitted");

  const draftOf = (task: PeerReviewTask): Draft => drafts[task.id] ?? { score: "", feedback: "", rubric: {} };

  const patchDraft = (task: PeerReviewTask, patch: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [task.id]: { ...draftOf(task), ...patch } }));

  const submit = async (task: PeerReviewTask) => {
    if (busyId) return;
    const draft = draftOf(task);
    const feedback = draft.feedback.trim();
    if (!feedback) { toast.error("Write feedback for your classmate before submitting."); return; }
    const scoreNum = draft.score.trim() === "" ? null : Number(draft.score);
    if (scoreNum !== null && (!Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100)) {
      toast.error("The peer score must be between 0 and 100, or left blank.");
      return;
    }
    const rubricScores: Record<string, number> = {};
    for (const criterion of task.rubric?.criteria ?? []) {
      const raw = draft.rubric[criterion.id];
      if (raw !== undefined && raw !== "") {
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) { toast.error(`Enter a valid score for "${criterion.name}".`); return; }
        rubricScores[criterion.id] = Math.min(Number(criterion.max_points) || 0, value);
      }
    }
    setBusyId(task.id);
    try {
      await academicApi.submitPeerReview(task.id, scoreNum, feedback, rubricScores);
      toast.success("Peer review submitted. Thank you!");
      setDrafts((prev) => { const next = { ...prev }; delete next[task.id]; return next; });
      await onSubmitted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit the peer review.");
    } finally { setBusyId(""); }
  };

  if (pending.length === 0 && completed.length === 0 && received.length === 0) return null;

  return (
    <section className={cn(panelClass, "p-4 sm:p-5", className)} aria-label="Peer reviews">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-emerald-900"><MessageSquareHeart className="h-4 w-4" /> Peer review</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {pending.length > 0 ? `You have ${pending.length} review${pending.length === 1 ? "" : "s"} to complete.` : "You have no peer reviews waiting."} Reviews are private: only you, the classmate and staff can read them.
          </p>
        </div>
        {pending.length > 0 && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">{pending.length} to do</span>}
      </div>

      {pending.length > 0 && (
        <div className="mt-3 space-y-2">
          {pending.map((task) => {
            const draft = draftOf(task);
            const open = openId === task.id;
            return (
              <div key={task.id} className="rounded-xl border border-amber-200 bg-amber-50/40">
                <button type="button" onClick={() => setOpenId(open ? null : task.id)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-900">{task.assignment_title}</span>
                    <span className="block text-[11px] text-slate-500">
                      Review {task.reviewee_name}&apos;s work · Peer review due {task.peer_review_due_at ?? task.due_date ?? "—"}
                    </span>
                  </span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} />
                </button>
                {open && (
                  <div className="space-y-3 border-t border-amber-200/70 px-3 py-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Work submitted by {task.reviewee_name}</p>
                      {task.response_text ? (
                        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-700">{task.response_text}</p>
                      ) : (
                        <p className="mt-1.5 text-sm text-slate-500">No written response was submitted{task.attachment_path ? " — see the attached file." : "."}</p>
                      )}
                      {task.attachment_path && onPreviewAttachment && (
                        <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => onPreviewAttachment(task.attachment_path as string, `${task.reviewee_name}'s attachment`)}>
                          <Eye className="mr-1.5 h-4 w-4" /> Preview attachment
                        </Button>
                      )}
                    </div>

                    {(task.rubric?.criteria ?? []).length > 0 && (
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{task.rubric?.title || "Rubric"}</p>
                        {(task.rubric?.criteria ?? []).map((criterion) => (
                          <div key={criterion.id} className="grid gap-1 sm:grid-cols-[1fr_110px] sm:items-center">
                            <div>
                              <Label htmlFor={`pr-${task.id}-${criterion.id}`} className="text-sm font-medium text-slate-800">{criterion.name}</Label>
                              {criterion.description && <p className="text-[11px] text-slate-500">{criterion.description}</p>}
                            </div>
                            <div className="flex items-center gap-1">
                              <Input
                                id={`pr-${task.id}-${criterion.id}`}
                                type="number"
                                min={0}
                                max={criterion.max_points}
                                placeholder="0"
                                value={draft.rubric[criterion.id] ?? ""}
                                onChange={(e) => patchDraft(task, { rubric: { ...draft.rubric, [criterion.id]: e.target.value } })}
                                className="h-9"
                              />
                              <span className="text-xs text-slate-400">/ {criterion.max_points}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
                      <div>
                        <Label htmlFor={`pr-score-${task.id}`}>Overall score (0–100, optional)</Label>
                        <Input id={`pr-score-${task.id}`} className="mt-1 bg-white" type="number" min={0} max={100} value={draft.score} onChange={(e) => patchDraft(task, { score: e.target.value })} placeholder="e.g. 80" />
                      </div>
                      <div>
                        <Label htmlFor={`pr-fb-${task.id}`}>Feedback for {task.reviewee_name}</Label>
                        <Textarea id={`pr-fb-${task.id}`} className="mt-1 bg-white" rows={3} value={draft.feedback} onChange={(e) => patchDraft(task, { feedback: e.target.value })} placeholder="Be kind and specific: what worked well, and what could be improved?" />
                      </div>
                    </div>
                    <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={busyId === task.id} onClick={() => void submit(task)}>
                      {busyId === task.id ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />} Submit peer review
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {completed.length > 0 && (
        <div className="mt-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Reviews you completed ({completed.length})</p>
          <ul className="mt-1.5 space-y-1">
            {completed.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">{task.assignment_title} — {task.reviewee_name}</span>
                <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Submitted{task.score !== null && task.score !== undefined ? ` · ${task.score}/100` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {received.length > 0 && (
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400"><Star className="h-3.5 w-3.5" /> Peer feedback you received ({received.length})</p>
          <ul className="mt-1.5 space-y-2">
            {received.map((review) => (
              <li key={review.id} className="rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2.5 text-sm">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-950">{review.assignmentTitle}</span>
                  {review.score !== null && <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">Peer score {review.score}/100</span>}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{review.feedback}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
