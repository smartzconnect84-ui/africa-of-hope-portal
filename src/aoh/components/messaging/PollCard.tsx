import { useState } from "react";
import { BarChart3, Check, Clock, Trash2 } from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import type { ThreadPoll } from "@/aoh/lib/messaging";
import type { User } from "@/aoh/types";

/** Poll card shown in a conversation timeline, with live vote totals. */
export default function PollCard({
  poll,
  meId,
  creator,
  onVote,
  onDelete,
}: {
  poll: ThreadPoll;
  meId: string;
  creator?: User;
  onVote: (optionIndex: number) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const expired = !!poll.expires_at && new Date(poll.expires_at).getTime() <= Date.now();
  const myVotes = new Set(poll.votes.filter((vote) => vote.user_id === meId).map((vote) => vote.option_index));
  const voters = new Set(poll.votes.map((vote) => vote.user_id)).size;

  async function vote(index: number) {
    if (expired || busy !== null) return;
    // In single-choice polls, tapping the selected option again changes nothing.
    if (!poll.multiple && myVotes.has(index)) return;
    setBusy(index);
    try {
      await onVote(index);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!onDelete || deleting) return;
    if (!window.confirm("Delete this poll?")) return;
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <article className="w-full max-w-[420px] rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-sm">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#e7f8ef] text-[#075e54]">
          <BarChart3 className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#0a7c68]">
            Poll{poll.multiple ? " · multiple choice" : ""} · {creator?.name ?? "Portal member"}
          </p>
          <h3 className="mt-0.5 whitespace-pre-wrap break-words text-[14px] font-semibold leading-snug text-slate-900">
            {poll.question}
          </h3>
        </div>
        {onDelete && (
          <button
            type="button"
            onClick={() => void remove()}
            disabled={deleting}
            aria-label="Delete poll"
            title="Delete poll"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-2.5 space-y-1.5" role="group" aria-label={poll.question}>
        {poll.options.map((option, index) => {
          const count = poll.votes.filter((vote) => vote.option_index === index).length;
          const pct = voters > 0 ? Math.round((count / voters) * 100) : 0;
          const selected = myVotes.has(index);
          return (
            <button
              key={`${index}-${option.text}`}
              type="button"
              onClick={() => void vote(index)}
              disabled={expired || busy !== null}
              aria-pressed={selected}
              className={cn(
                "relative flex w-full items-center gap-2 overflow-hidden rounded-lg border px-2.5 py-2 text-left text-[12.5px] transition",
                selected
                  ? "border-[#25d366] bg-[#e7f8ef] font-semibold text-[#075e54]"
                  : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100",
                (expired || busy !== null) && "cursor-default opacity-80",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("absolute inset-y-0 left-0 transition-[width]", selected ? "bg-[#25d366]/20" : "bg-slate-200/80")}
                style={{ width: `${pct}%` }}
              />
              <span className="relative grid h-4 w-4 shrink-0 place-items-center rounded-full border border-current/30">
                {selected && <Check className="h-3 w-3" aria-hidden="true" />}
              </span>
              <span className="relative min-w-0 flex-1 break-words">{option.text}</span>
              <span className="relative shrink-0 text-[11px] font-semibold tabular-nums text-slate-600">
                {count} · {pct}%
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500">
        <span>{voters} {voters === 1 ? "vote" : "votes"}</span>
        {poll.multiple && <span>Select one or more</span>}
        {poll.expires_at && (
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {expired ? "Closed" : `Ends ${new Date(poll.expires_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`}
          </span>
        )}
        {expired && !poll.expires_at && <span>Closed</span>}
      </div>
    </article>
  );
}
