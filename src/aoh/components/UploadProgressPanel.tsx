import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { useUploadTasks } from "@/aoh/lib/uploadProgress";

/** Global upload cards: spinner, file name and exact percentage for every upload. */
export default function UploadProgressPanel() {
  const tasks = useUploadTasks();
  if (tasks.length === 0) return null;
  return (
    <div
      data-upload-progress
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[130] flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:w-80"
    >
      {tasks.map((task) => (
        <div key={task.id} className="rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur">
          <div className="flex items-center gap-2">
            {task.status === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            ) : task.status === "done" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-700" aria-hidden="true" />
            )}
            <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800">{task.name}</p>
            <span className="shrink-0 text-xs font-bold tabular-nums text-emerald-800">
              {task.status === "error" ? "Failed" : `${task.percent}%`}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-200",
                task.status === "error" ? "bg-rose-500" : "bg-emerald-600",
              )}
              style={{ width: `${task.percent}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
