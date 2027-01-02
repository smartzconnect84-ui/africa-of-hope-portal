import { useMemo, useState } from "react";
import { CalendarDays, CheckCircle2, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { calendarKindLabel, formatCalendarDate, formatCalendarRange } from "@/aoh/lib/academicCalendar";
import type { AcademicCalendarEvent } from "@/aoh/types";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Checkbox } from "@/aoh/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";

type Draft = Omit<AcademicCalendarEvent, "id"> & { id?: string };

const KINDS: AcademicCalendarEvent["kind"][] = ["opening", "term", "intake", "cohort", "deadline", "exam", "holiday", "event"];
const AUDIENCES: AcademicCalendarEvent["audience"][] = ["public", "students", "staff", "all"];

const emptyDraft = (sortOrder: number): Draft => ({
  title: "",
  kind: "intake",
  startDate: "",
  endDate: "",
  note: "",
  audience: "public",
  published: true,
  sortOrder,
});

/** Central academic calendar management. Dates saved here flow to public pages and dashboards. */
export default function AcademicCalendarAdmin() {
  const { state, saveAcademicCalendarEvent, deleteAcademicCalendarEvent } = useApp();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(1));
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");

  const events = useMemo(() => {
    const rows = state.academicCalendar ?? [];
    return [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.startDate.localeCompare(b.startDate));
  }, [state.academicCalendar]);

  const startCreate = () => {
    setDraft(emptyDraft(events.length + 1));
    setOpen(true);
  };

  const startEdit = (event: AcademicCalendarEvent) => {
    setDraft({ ...event });
    setOpen(true);
  };

  const save = async () => {
    if (!draft.title.trim()) { toast.error("Enter a calendar title."); return; }
    if (!draft.startDate) { toast.error("Choose a start date."); return; }
    if (draft.endDate && draft.endDate < draft.startDate) { toast.error("The end date must be on or after the start date."); return; }
    setSaving(true);
    try {
      const error = await saveAcademicCalendarEvent({ ...draft, endDate: draft.endDate || draft.startDate });
      if (error) { toast.error(error); return; }
      toast.success(draft.id ? "Calendar event updated." : "Calendar event added.");
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (event: AcademicCalendarEvent) => {
    if (!window.confirm(`Delete "${event.title}" from the academic calendar? It will disappear from public pages and dashboards.`)) return;
    setBusyId(event.id);
    try {
      const error = await deleteAcademicCalendarEvent(event.id);
      if (error) { toast.error(error); return; }
      toast.success("Calendar event deleted.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Academic Calendar"
        subtitle="One calendar for admissions, cohort registration, student and instructor dashboards, and public announcements"
        action={
          <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={startCreate}>
            <Plus className="mr-1.5 h-4 w-4" /> Add calendar date
          </Button>
        }
      />

      <div className={cn(panelClass, "p-4")}>
        {events.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No academic calendar events" hint="Add opening dates, semesters, intake windows and deadlines. Published events show on the public website." />
        ) : (
          <ul className="space-y-2">
            {events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-semibold text-slate-900">{event.title}</p>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">{calendarKindLabel(event.kind)}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", event.published ? "bg-sky-100 text-sky-800" : "bg-slate-200 text-slate-600")}>{event.published ? "Published" : "Draft"}</span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-700">{formatCalendarRange(event.startDate, event.endDate)}</p>
                  {event.note && <p className="mt-0.5 text-xs text-slate-500">{event.note}</p>}
                  <p className="mt-0.5 text-[11px] text-slate-500">Visible to: {event.audience} · Order {event.sortOrder}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="outline" className="h-8" onClick={() => startEdit(event)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 text-rose-600" disabled={busyId === event.id} onClick={() => void remove(event)}>
                    {busyId === event.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-1 h-3.5 w-3.5" />} Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="flex items-start gap-2 rounded-xl border border-emerald-900/10 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-900">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Self-paced students are never forced into fixed semester dates. The published calendar is shown for cohort-based and on-site schedules, and self-paced learners follow their approved individual plan.
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-[min(34rem,calc(100%-1.5rem))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft.id ? "Edit calendar event" : "Add calendar event"}</DialogTitle>
            <DialogDescription>Published dates appear on the public academic calendar, admissions page and dashboards.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cal-title">Title</Label>
              <Input id="cal-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Second semester" />
            </div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={draft.kind} onValueChange={(v) => setDraft({ ...draft, kind: v as AcademicCalendarEvent["kind"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {KINDS.map((kind) => <SelectItem key={kind} value={kind}>{calendarKindLabel(kind)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Visible to</Label>
              <Select value={draft.audience} onValueChange={(v) => setDraft({ ...draft, audience: v as AcademicCalendarEvent["audience"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {AUDIENCES.map((audience) => <SelectItem key={audience} value={audience}>{audience}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-start">Start date</Label>
              <Input id="cal-start" type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-end">End date (optional)</Label>
              <Input id="cal-end" type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-order">Display order</Label>
              <Input id="cal-order" type="number" min={1} value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: Math.max(1, Number(e.target.value) || 1) })} />
            </div>
            <label className="flex cursor-pointer items-center gap-2 self-end rounded-xl border border-slate-200 p-2.5 text-xs">
              <Checkbox checked={draft.published} onCheckedChange={(v) => setDraft({ ...draft, published: v === true })} />
              <span className="font-medium text-slate-800">Published (visible publicly)</span>
            </label>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cal-note">Note (optional)</Label>
              <Textarea id="cal-note" rows={2} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="Short explanation shown under the date." />
            </div>
            {draft.startDate && (
              <p className="text-xs text-slate-500 sm:col-span-2">Preview: {formatCalendarRange(draft.startDate, draft.endDate || draft.startDate)} · starts {formatCalendarDate(draft.startDate)}</p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" className="bg-emerald-700 hover:bg-emerald-800" disabled={saving} onClick={() => void save()}>
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} {draft.id ? "Save changes" : "Add event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
