import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, BarChart3, Copy, Eye, FolderPlus, History, ImagePlus, Loader2, Megaphone, Pause, Pencil,
  Play, Plus, Power, RefreshCw, Trash2, Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/aoh/context/AppContext";
import { applyCalendarCopy, applyCalendarCopyDeep, calendarCopy } from "@/aoh/lib/academicCalendar";
import { usePermission } from "@/aoh/hooks/usePermission";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/aoh/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/aoh/components/ui/dialog";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import PromotionCreative from "./PromotionCreative";
import { useUploadPercent } from "@/aoh/lib/uploadProgress";
import {
  addPromotionCategory, createPromotion, deletePromotion, deletePromotionCategory, duplicatePromotion,
  FREQUENCY_OPTIONS, listAllPromotions, listPromotionActivity, listPromotionCategories, loadPromotionStats,
  logPromotionActivity, LOCATION_OPTIONS, PORTAL_PAGE_OPTIONS, PROMOTION_TEMPLATES, promotionPhase,
  PUBLIC_PAGE_OPTIONS, updatePromotion, uploadPromotionImage, DISPLAY_STYLES,
  type Promotion, type PromotionActivity, type PromotionCategory, type PromotionInput, type PromotionStatsRow,
} from "@/aoh/lib/promotions";

const emptyInput: PromotionInput = {
  title: "", subtitle: "", description: "", category: "General Advertisements", template: "custom",
  displayStyle: "modal", status: "draft", bannerImageUrl: "", backgroundImageUrl: "",
  backgroundColor: "#16803C", textColor: "#ffffff", accentColor: "#D4AF37", fontFamily: "Inter",
  ctaText: "Learn More", ctaUrl: "/", secondaryText: "", secondaryUrl: "", startsAt: "", endsAt: "",
  countdownEnabled: false, countdownTarget: "", locations: ["public_home"], selectedPages: [],
  triggerType: "immediate", delaySeconds: 0, frequency: "once_session", autoDismissSeconds: 0,
  showCloseButton: true, priority: 0,
};

function toLocalInput(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function promotionToInput(p: Promotion): PromotionInput {
  return {
    title: p.title, subtitle: p.subtitle, description: p.description, category: p.category, template: p.template,
    displayStyle: p.displayStyle, status: p.status, bannerImageUrl: p.bannerImageUrl, backgroundImageUrl: p.backgroundImageUrl,
    backgroundColor: p.backgroundColor, textColor: p.textColor, accentColor: p.accentColor, fontFamily: p.fontFamily,
    ctaText: p.ctaText, ctaUrl: p.ctaUrl, secondaryText: p.secondaryText, secondaryUrl: p.secondaryUrl,
    startsAt: toLocalInput(p.startsAt), endsAt: toLocalInput(p.endsAt), countdownEnabled: p.countdownEnabled,
    countdownTarget: toLocalInput(p.countdownTarget), locations: p.locations, selectedPages: p.selectedPages,
    triggerType: p.triggerType, delaySeconds: p.delaySeconds, frequency: p.frequency, autoDismissSeconds: p.autoDismissSeconds,
    showCloseButton: p.showCloseButton, priority: p.priority,
  };
}

function draftToPromotion(input: PromotionInput): Promotion {
  const now = new Date().toISOString();
  return {
    ...input, id: "preview", title: input.title || "Campaign preview", createdBy: "", publishedAt: "",
    createdAt: now, updatedAt: now,
    startsAt: input.startsAt ? new Date(input.startsAt).toISOString() : "",
    endsAt: input.endsAt ? new Date(input.endsAt).toISOString() : "",
    countdownTarget: input.countdownTarget ? new Date(input.countdownTarget).toISOString() : "",
  };
}

const phaseTone: Record<string, string> = {
  Active: "bg-emerald-100 text-emerald-800",
  Scheduled: "bg-sky-100 text-sky-800",
  Expired: "bg-slate-200 text-slate-700",
  Paused: "bg-amber-100 text-amber-800",
  Archived: "bg-slate-100 text-slate-500",
  Draft: "bg-slate-100 text-slate-600",
};

function ImageField({ label, value, onChange, onError, folder }: { label: string; value: string; onChange: (url: string) => void; onError: (msg: string) => void; folder: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const uploadPercent = useUploadPercent();
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadPromotionImage(file);
      onChange(url);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };
  return (
    <div>
      <Label>{label}</Label>
      <div className="mt-1 flex items-center gap-2">
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={`Paste a URL or upload an image for ${folder}`} />
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> {uploadPercent ?? 0}%</> : <><Upload className="h-4 w-4" /> Upload</>}
        </Button>
      </div>
      {value ? <img src={value} alt="Preview" className="mt-2 h-20 w-full rounded-lg border object-cover" loading="lazy" /> : null}
    </div>
  );
}

export default function PromotionManager() {
  const { currentUser, state } = useApp();
  const liveCalendarCopy = useMemo(() => calendarCopy(state.academicCalendar), [state.academicCalendar]);
  const canManageCms = usePermission("cms.manage");
  const canManageAnnouncements = usePermission("announcements.manage");
  const canManage = canManageCms || canManageAnnouncements;
  const actor = useMemo(() => ({ id: currentUser?.id, name: currentUser?.name || currentUser?.email || "Administrator" }), [currentUser]);

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [categories, setCategories] = useState<PromotionCategory[]>([]);
  const [stats, setStats] = useState<PromotionStatsRow[]>([]);
  const [activity, setActivity] = useState<PromotionActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState("");
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"campaigns" | "analytics" | "categories" | "activity">("campaigns");
  const [statusFilter, setStatusFilter] = useState("All");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [form, setForm] = useState<PromotionInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Promotion | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Promotion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [newCategory, setNewCategory] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reportId, setReportId] = useState("all");

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError("");
    try {
      const [list, cats] = await Promise.all([listAllPromotions(), listPromotionCategories()]);
      setPromotions(applyCalendarCopyDeep(list, liveCalendarCopy));
      setCategories(cats);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load promotions.");
      return false;
    } finally {
      setLoading(false);
    }
  }, [liveCalendarCopy]);

  const loadStats = useCallback(async (from: string, to: string, notify = false): Promise<boolean> => {
    setStatsLoading(true);
    setStatsError("");
    try {
      const fromIso = from ? new Date(`${from}T00:00:00`).toISOString() : undefined;
      const toIso = to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined;
      setStats(await loadPromotionStats(fromIso, toIso));
      if (notify) toast.success("Promotion report refreshed.");
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load the promotion report.";
      setStatsError(message);
      if (notify) toast.error(message);
      return false;
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const loadActivity = useCallback(async (notify = false): Promise<boolean> => {
    setActivityLoading(true);
    setActivityError("");
    try {
      setActivity(await listPromotionActivity());
      if (notify) toast.success("Promotion activity refreshed.");
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load promotion activity.";
      setActivityError(message);
      if (notify) toast.error(message);
      return false;
    } finally {
      setActivityLoading(false);
    }
  }, []);

  const refreshCurrent = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const loadOk = await load();
      const extras: boolean[] = [];
      if (tab === "analytics") extras.push(await loadStats(fromDate, toDate, true));
      else if (tab === "activity") extras.push(await loadActivity(true));
      if (loadOk && extras.every(Boolean)) toast.success("Promotions refreshed.");
      else if (!loadOk) toast.error("Could not load promotions.");
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (tab === "analytics") void loadStats(fromDate, toDate); }, [tab, fromDate, toDate, loadStats]);
  useEffect(() => { if (tab === "activity") void loadActivity(); }, [tab, loadActivity]);

  const categoryNames = useMemo(() => {
    const names = [...categories.map((c) => c.name)];
    for (const name of new Set(promotions.map((p) => p.category))) if (!names.includes(name)) names.push(name);
    if (!names.length) names.push("General Advertisements", "Custom Campaigns");
    return names;
  }, [categories, promotions]);

  const visible = useMemo(() => {
    return promotions.filter((p) => statusFilter === "All" || promotionPhase(p) === statusFilter);
  }, [promotions, statusFilter]);

  const filteredStats = useMemo(() => (reportId === "all" ? stats : stats.filter((s) => s.promotionId === reportId)), [stats, reportId]);

  const totals = useMemo(() => {
    const base = filteredStats.reduce(
      (acc, s) => ({
        impressions: acc.impressions + s.impressions,
        uniqueVisitors: acc.uniqueVisitors + s.uniqueVisitors,
        clicks: acc.clicks + s.clicks,
        dismissals: acc.dismissals + s.dismissals,
      }),
      { impressions: 0, uniqueVisitors: 0, clicks: 0, dismissals: 0 },
    );
    return { ...base, ctr: base.impressions ? (base.clicks / base.impressions) * 100 : 0 };
  }, [filteredStats]);

  const phaseCounts = useMemo(() => {
    const counts = { Active: 0, Scheduled: 0, Expired: 0 };
    for (const p of promotions) {
      const phase = promotionPhase(p);
      if (phase === "Active" || phase === "Scheduled" || phase === "Expired") counts[phase] += 1;
    }
    return counts;
  }, [promotions]);

  if (!canManage) {
    return <EmptyState icon={Megaphone} title="No access" hint="You do not have permission to manage promotions." />;
  }

  const openCreate = () => { setEditing(null); setForm({ ...emptyInput, locations: ["public_home"], selectedPages: [] }); setEditorOpen(true); };
  const openEdit = (p: Promotion) => { const current = applyCalendarCopyDeep(p, liveCalendarCopy); setEditing(current); setForm(promotionToInput(current)); setEditorOpen(true); };

  const applyTemplate = (templateId: string) => {
    const t = PROMOTION_TEMPLATES.find((x) => x.id === templateId);
    if (!t) { setForm((f) => ({ ...f, template: "custom", category: f.category })); return; }
    setForm((f) => ({
      ...f, template: t.id, category: categoryNames.includes(t.category) ? t.category : f.category,
      displayStyle: t.displayStyle, backgroundColor: t.backgroundColor, textColor: t.textColor,
      accentColor: t.accentColor, fontFamily: t.fontFamily, title: f.title || applyCalendarCopy(t.title, liveCalendarCopy), subtitle: f.subtitle || applyCalendarCopy(t.subtitle, liveCalendarCopy),
      description: f.description || applyCalendarCopy(t.description, liveCalendarCopy), ctaText: t.ctaText, ctaUrl: t.ctaUrl, countdownEnabled: t.countdownEnabled,
    }));
  };

  const save = async () => {
    if (!form.title.trim()) { toast.error("Enter a campaign title."); return; }
    if (!form.locations.length) { toast.error("Choose at least one display location."); return; }
    if ((form.locations.includes("public_selected") || form.locations.includes("portal_selected")) && !form.selectedPages.length) {
      toast.error("Choose at least one page or dashboard for the selected-page targeting.");
      return;
    }
    const start = form.startsAt ? new Date(form.startsAt) : null;
    const end = form.endsAt ? new Date(form.endsAt) : null;
    if (start && Number.isNaN(start.getTime())) { toast.error("Enter a valid start date."); return; }
    if (end && Number.isNaN(end.getTime())) { toast.error("Enter a valid end date."); return; }
    if (start && end && end <= start) { toast.error("The end date must be after the start date."); return; }
    if (form.status === "scheduled" && !start) { toast.error("Choose a start date for a scheduled campaign."); return; }
    if (form.countdownEnabled && !form.countdownTarget && !form.endsAt) { toast.error("Add an end date or countdown target for the countdown timer."); return; }
    let status = form.status;
    if (status === "published" && start && start.getTime() > Date.now()) status = "scheduled";
    if (status === "published" && end && end.getTime() <= Date.now()) { toast.error("Set a future end date before publishing."); return; }
    const payload: PromotionInput = { ...form, status, startsAt: status === "published" && !form.startsAt ? new Date().toISOString() : form.startsAt };
    setSaving(true);
    try {
      const saved = editing ? await updatePromotion(editing.id, payload) : await createPromotion(payload, currentUser?.id ?? null);
      const action = editing ? "updated" : saved.status === "published" ? "published" : saved.status === "scheduled" ? "scheduled" : "created";
      await logPromotionActivity(action, saved, actor, { status: saved.status });
      toast.success(editing ? "Campaign updated." : saved.status === "published" ? "Campaign published." : saved.status === "scheduled" ? "Campaign scheduled." : "Campaign saved.");
      setEditorOpen(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the campaign.");
    } finally {
      setSaving(false);
    }
  };

  const quickAction = async (p: Promotion, status: PromotionInput["status"], label: string) => {
    if (status === "published") {
      if (p.endsAt && new Date(p.endsAt).getTime() <= Date.now()) { toast.error("Set a future end date before activating this campaign."); return; }
    }
    setBusyId(p.id);
    try {
      const patch: Partial<PromotionInput> = { status };
      if (status === "published" && !p.startsAt) patch.startsAt = new Date().toISOString();
      const saved = await updatePromotion(p.id, patch);
      await logPromotionActivity(label, saved, actor, { status });
      toast.success(`Campaign ${label}.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const duplicate = async (p: Promotion) => {
    setBusyId(p.id);
    try {
      const copy = await duplicatePromotion(p, currentUser?.id ?? null);
      await logPromotionActivity("duplicated", copy, actor, { sourceId: p.id });
      toast.success("Campaign duplicated as a draft.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not duplicate the campaign.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await deletePromotion(pendingDelete.id);
      await logPromotionActivity("deleted", pendingDelete, actor, {});
      toast.success("Campaign deleted.");
      setPendingDelete(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the campaign.");
    } finally {
      setDeleting(false);
    }
  };

  const addCategory = async () => {
    if (!newCategory.trim()) return;
    try {
      const cat = await addPromotionCategory(newCategory, currentUser?.id ?? null);
      await logPromotionActivity("category_added", null, actor, { category: cat.name });
      toast.success("Category added.");
      setNewCategory("");
      setCategories(await listPromotionCategories());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add the category.");
    }
  };

  const removeCategory = async (c: PromotionCategory) => {
    if (!window.confirm(`Delete the category "${c.name}"?`)) return;
    try {
      await deletePromotionCategory(c.id);
      await logPromotionActivity("category_deleted", null, actor, { category: c.name });
      toast.success("Category deleted.");
      setCategories(await listPromotionCategories());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the category.");
    }
  };

  const toggleLocation = (value: string) => {
    setForm((f) => {
      const has = f.locations.includes(value);
      const locations = has ? f.locations.filter((l) => l !== value) : [...f.locations, value];
      const needsPages = locations.includes("public_selected") || locations.includes("portal_selected");
      return { ...f, locations, selectedPages: needsPages ? f.selectedPages : [] };
    });
  };

  const togglePage = (value: string) => {
    setForm((f) => ({ ...f, selectedPages: f.selectedPages.includes(value) ? f.selectedPages.filter((p) => p !== value) : [...f.selectedPages, value] }));
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Promotions & Pop-up Manager"
        subtitle="Create, schedule, preview and measure promotional campaigns for the public website and portal."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void refreshCurrent()} disabled={loading || refreshing}><RefreshCw className={cn("mr-1 h-4 w-4", (loading || refreshing) && "animate-spin")} /> Refresh</Button>
            <Button onClick={openCreate} className="bg-emerald-700 hover:bg-emerald-800"><Plus className="mr-1 h-4 w-4" /> New campaign</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Active campaigns", value: phaseCounts.Active, tone: "text-emerald-800" },
          { label: "Scheduled campaigns", value: phaseCounts.Scheduled, tone: "text-sky-800" },
          { label: "Expired campaigns", value: phaseCounts.Expired, tone: "text-slate-700" },
          { label: "Total campaigns", value: promotions.length, tone: "text-emerald-900" },
        ].map((card) => (
          <div key={card.label} className={cn(panelClass, "p-4")}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{card.label}</p>
            <p className={cn("mt-1 text-3xl font-black", card.tone)}>{card.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {([["campaigns", "Campaigns", Megaphone], ["analytics", "Analytics", BarChart3], ["categories", "Categories", FolderPlus], ["activity", "Activity log", History]] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={cn("inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition", tab === key ? "bg-emerald-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-emerald-50")}>
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {error ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div> : null}

      {tab === "campaigns" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {["All", "Active", "Scheduled", "Expired", "Paused", "Archived", "Draft"].map((phase) => (
              <button key={phase} type="button" onClick={() => setStatusFilter(phase)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", statusFilter === phase ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>{phase}</button>
            ))}
          </div>
          {loading ? (
            <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading campaigns…</div>
          ) : visible.length === 0 ? (
            <EmptyState icon={Megaphone} title="No promotional campaigns" hint="Create a campaign and publish it to the public site or portal." />
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {visible.map((p) => {
                const phase = promotionPhase(p);
                const busy = busyId === p.id;
                return (
                  <div key={p.id} className={cn(panelClass, "flex flex-col gap-3 p-4")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-semibold text-slate-900">{p.title}</h3>
                          <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", phaseTone[phase])}>{phase}</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{p.category} · {DISPLAY_STYLES.find((s) => s.value === p.displayStyle)?.label}</p>
                        {p.subtitle ? <p className="mt-1 line-clamp-1 text-xs text-slate-600">{p.subtitle}</p> : null}
                      </div>
                      {p.bannerImageUrl ? <img src={p.bannerImageUrl} alt="" className="h-14 w-20 rounded-lg object-cover" loading="lazy" /> : null}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <p>Starts: {p.startsAt ? new Date(p.startsAt).toLocaleString() : "When published"} · Ends: {p.endsAt ? new Date(p.endsAt).toLocaleString() : "No end date"}</p>
                      <p className="mt-0.5">Locations: {p.locations.length ? p.locations.map((l) => LOCATION_OPTIONS.find((o) => o.value === l)?.label || l).join(", ") : "None"}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => { setPreview(draftToPromotion(promotionToInput(p))); }}><Eye className="mr-1 h-3.5 w-3.5" /> Preview</Button>
                      <Button size="sm" variant="outline" onClick={() => openEdit(p)}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>
                      {p.status !== "published" && p.status !== "archived" && phase !== "Expired" ? (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void quickAction(p, "published", "activated")}><Power className="mr-1 h-3.5 w-3.5" /> Activate</Button>
                      ) : null}
                      {p.status === "published" ? (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void quickAction(p, "paused", "paused")}><Pause className="mr-1 h-3.5 w-3.5" /> Pause</Button>
                      ) : null}
                      {p.status === "published" || p.status === "paused" ? (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void quickAction(p, "draft", "deactivated")}><Power className="mr-1 h-3.5 w-3.5" /> Deactivate</Button>
                      ) : null}
                      {p.status !== "archived" ? (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void quickAction(p, "archived", "archived")}><Archive className="mr-1 h-3.5 w-3.5" /> Archive</Button>
                      ) : (
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => void quickAction(p, "draft", "restored to draft")}><Play className="mr-1 h-3.5 w-3.5" /> Restore</Button>
                      )}
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void duplicate(p)}><Copy className="mr-1 h-3.5 w-3.5" /> Duplicate</Button>
                      <Button size="sm" variant="ghost" aria-label={`Delete campaign ${p.title}`} className="text-rose-600" onClick={() => setPendingDelete(p)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "analytics" && (
        <div className="space-y-4">
          <div className={cn(panelClass, "flex flex-wrap items-end gap-3 p-4")}>
            <div><Label>From</Label><Input type="date" className="mt-1" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></div>
            <div><Label>To</Label><Input type="date" className="mt-1" value={toDate} onChange={(e) => setToDate(e.target.value)} /></div>
            <div className="w-full min-w-0 sm:min-w-[14rem] sm:flex-1"><Label>Campaign report</Label>
              <Select value={reportId} onValueChange={setReportId}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All campaigns</SelectItem>
                  {promotions.map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={() => void loadStats(fromDate, toDate, true)} disabled={statsLoading}><RefreshCw className={cn("mr-1 h-4 w-4", statsLoading && "animate-spin")} /> Refresh report</Button>
          </div>
          {statsError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{statsError}</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: "Total impressions", value: totals.impressions },
              { label: "Unique visitors", value: totals.uniqueVisitors },
              { label: "CTA clicks", value: totals.clicks },
              { label: "Click-through rate", value: `${totals.ctr.toFixed(1)}%` },
              { label: "Dismissals", value: totals.dismissals },
            ].map((item) => (
              <div key={item.label} className={cn(panelClass, "p-4")}>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{item.label}</p>
                <p className="mt-1 text-2xl font-black text-emerald-900">{item.value}</p>
              </div>
            ))}
          </div>
          <div className={cn(panelClass, "overflow-x-auto p-4")}>
            {filteredStats.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">No campaign activity in this date range yet.</p>
            ) : (
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="p-2">Campaign</th><th className="p-2">Impressions</th><th className="p-2">Unique visitors</th><th className="p-2">Clicks</th><th className="p-2">CTR</th><th className="p-2">Dismissals</th></tr>
                </thead>
                <tbody>
                  {filteredStats.map((s) => {
                    const p = promotions.find((x) => x.id === s.promotionId);
                    const ctr = s.impressions ? ((s.clicks / s.impressions) * 100).toFixed(1) : "0.0";
                    return (
                      <tr key={s.promotionId} className="border-t border-slate-100">
                        <td className="p-2 font-medium text-slate-800">{p?.title || "Deleted campaign"}</td>
                        <td className="p-2">{s.impressions}</td><td className="p-2">{s.uniqueVisitors}</td><td className="p-2">{s.clicks}</td><td className="p-2">{ctr}%</td><td className="p-2">{s.dismissals}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === "categories" && (
        <div className="space-y-4">
          <div className={cn(panelClass, "flex flex-wrap items-end gap-2 p-3 sm:p-4")}>
            <div className="w-full min-w-0 flex-1 sm:min-w-[16rem]"><Label>New category name</Label><Input className="mt-1" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="e.g. Graduation 2027" /></div>
            <Button onClick={() => void addCategory()} className="bg-emerald-700"><Plus className="mr-1 h-4 w-4" /> Add category</Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((c) => (
              <div key={c.id} className={cn(panelClass, "flex items-center justify-between gap-2 p-3")}>
                <span className="text-sm font-medium text-slate-800">{c.name}{c.isCustom ? <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Custom</span> : null}</span>
                {c.isCustom ? <Button size="icon" variant="ghost" aria-label={`Delete category ${c.name}`} className="text-rose-600" onClick={() => void removeCategory(c)}><Trash2 className="h-4 w-4" /></Button> : null}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "activity" && (
        <div className={cn(panelClass, "overflow-x-auto p-4")}>
          {activityError && <p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{activityError}</p>}
          {activityLoading ? <p role="status" className="p-4 text-sm text-slate-500">Loading activity…</p> : activity.length === 0 ? <p className="p-4 text-sm text-slate-500">No administrative activity logged yet.</p> : (
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-2">When</th><th className="p-2">Action</th><th className="p-2">Campaign</th><th className="p-2">Administrator</th></tr></thead>
              <tbody>
                {activity.map((a) => (
                  <tr key={a.id} className="border-t border-slate-100">
                    <td className="p-2 text-xs text-slate-500">{new Date(a.createdAt).toLocaleString()}</td>
                    <td className="p-2 font-medium capitalize">{a.action.replaceAll("_", " ")}</td>
                    <td className="p-2">{a.title || (typeof a.details.category === "string" ? a.details.category : "—")}</td>
                    <td className="p-2">{a.actorName || "Administrator"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Campaign editor */}
      <Dialog open={editorOpen} onOpenChange={(open) => { if (!saving) setEditorOpen(open); }}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit campaign" : "Create promotional campaign"}</DialogTitle>
            <DialogDescription>Design the campaign, choose where it appears, and set its schedule and display frequency.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="promo-category">Campaign category</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger id="promo-category" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>{categoryNames.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Start from a template</Label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {PROMOTION_TEMPLATES.map((t) => (
                  <button key={t.id} type="button" onClick={() => applyTemplate(t.id)} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition", form.template === t.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-emerald-50")}>{t.label}</button>
                ))}
                <button type="button" onClick={() => applyTemplate("custom")} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition", form.template === "custom" ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-emerald-50")}>Custom</button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label htmlFor="promo-title">Campaign title *</Label><Input id="promo-title" className="mt-1" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div><Label htmlFor="promo-subtitle">Subtitle or promotional message</Label><Input id="promo-subtitle" className="mt-1" value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} /></div>
            </div>
            <div><Label htmlFor="promo-desc">Main description</Label><Textarea id="promo-desc" className="mt-1" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ImageField label="Promotional banner / image" value={form.bannerImageUrl} onChange={(url) => setForm({ ...form, bannerImageUrl: url })} onError={(m) => toast.error(m)} folder="banner" />
              <ImageField label="Background image (optional)" value={form.backgroundImageUrl} onChange={(url) => setForm({ ...form, backgroundImageUrl: url })} onError={(m) => toast.error(m)} folder="background" />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div><Label htmlFor="promo-bg">Background color</Label><div className="mt-1 flex gap-1.5"><input id="promo-bg" type="color" value={form.backgroundColor} onChange={(e) => setForm({ ...form, backgroundColor: e.target.value })} className="h-9 w-10 rounded border" /><Input value={form.backgroundColor} onChange={(e) => setForm({ ...form, backgroundColor: e.target.value })} /></div></div>
              <div><Label htmlFor="promo-text">Text color</Label><div className="mt-1 flex gap-1.5"><input id="promo-text" type="color" value={form.textColor} onChange={(e) => setForm({ ...form, textColor: e.target.value })} className="h-9 w-10 rounded border" /><Input value={form.textColor} onChange={(e) => setForm({ ...form, textColor: e.target.value })} /></div></div>
              <div><Label htmlFor="promo-accent">Accent / gold color</Label><div className="mt-1 flex gap-1.5"><input id="promo-accent" type="color" value={form.accentColor} onChange={(e) => setForm({ ...form, accentColor: e.target.value })} className="h-9 w-10 rounded border" /><Input value={form.accentColor} onChange={(e) => setForm({ ...form, accentColor: e.target.value })} /></div></div>
              <div><Label htmlFor="promo-font">Typography</Label>
                <Select value={form.fontFamily} onValueChange={(v) => setForm({ ...form, fontFamily: v })}>
                  <SelectTrigger id="promo-font" className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Inter">Inter (modern)</SelectItem>
                    <SelectItem value="Georgia, serif">Georgia (classic serif)</SelectItem>
                    <SelectItem value="'Times New Roman', serif">Times (formal serif)</SelectItem>
                    <SelectItem value="Arial, sans-serif">Arial (clean sans)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="promo-style">Display style</Label>
              <Select value={form.displayStyle} onValueChange={(v) => setForm({ ...form, displayStyle: v as PromotionInput["displayStyle"] })}>
                <SelectTrigger id="promo-style" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>{DISPLAY_STYLES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
              </Select>
              <p className="mt-1 text-xs text-slate-500">{DISPLAY_STYLES.find((s) => s.value === form.displayStyle)?.hint}</p>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-800">Call-to-action buttons</p>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div><Label htmlFor="promo-cta-text">Primary button text</Label><Input id="promo-cta-text" className="mt-1" value={form.ctaText} onChange={(e) => setForm({ ...form, ctaText: e.target.value })} placeholder="Apply Now" /></div>
                <div><Label htmlFor="promo-cta-url">Primary destination URL or route</Label><Input id="promo-cta-url" className="mt-1" value={form.ctaUrl} onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })} placeholder="/admissions" /></div>
                <div><Label htmlFor="promo-secondary-text">Secondary button text (optional)</Label><Input id="promo-secondary-text" className="mt-1" value={form.secondaryText} onChange={(e) => setForm({ ...form, secondaryText: e.target.value })} /></div>
                <div><Label htmlFor="promo-secondary-url">Secondary destination URL</Label><Input id="promo-secondary-url" className="mt-1" value={form.secondaryUrl} onChange={(e) => setForm({ ...form, secondaryUrl: e.target.value })} /></div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-800">Schedule & publication</p>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div><Label htmlFor="promo-status">Status</Label>
                  <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as PromotionInput["status"] })}>
                    <SelectTrigger id="promo-status" className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="scheduled">Scheduled</SelectItem>
                      <SelectItem value="published">Published immediately</SelectItem>
                      <SelectItem value="paused">Paused</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div><Label htmlFor="promo-start">Start date and time</Label><Input id="promo-start" className="mt-1" type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></div>
                <div><Label htmlFor="promo-end">Expiration date and time</Label><Input id="promo-end" className="mt-1" type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></div>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.countdownEnabled} onChange={(e) => setForm({ ...form, countdownEnabled: e.target.checked })} /> Show countdown timer</label>
                {form.countdownEnabled ? <div><Label htmlFor="promo-countdown">Countdown target (defaults to expiration date)</Label><Input id="promo-countdown" className="mt-1" type="datetime-local" value={form.countdownTarget} onChange={(e) => setForm({ ...form, countdownTarget: e.target.value })} /></div> : null}
              </div>
              <div className="mt-2"><Label htmlFor="promo-priority">Priority (higher shows first)</Label><Input id="promo-priority" className="mt-1 max-w-[10rem]" type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 0 })} /></div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-800">Display locations</p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {LOCATION_OPTIONS.map((loc) => (
                  <label key={loc.value} className="flex items-start gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700">
                    <input type="checkbox" className="mt-0.5" checked={form.locations.includes(loc.value)} onChange={() => toggleLocation(loc.value)} /> {loc.label}
                  </label>
                ))}
              </div>
              {form.locations.includes("public_selected") ? (
                <div className="mt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Public pages</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {PUBLIC_PAGE_OPTIONS.map((page) => (
                      <button key={page.value} type="button" onClick={() => togglePage(`public:${page.value}`)} className={cn("rounded-full px-2.5 py-1 text-xs font-medium", form.selectedPages.includes(`public:${page.value}`) ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600")}>{page.label}</button>
                    ))}
                  </div>
                </div>
              ) : null}
              {form.locations.includes("portal_selected") ? (
                <div className="mt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Portal pages and dashboards</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {PORTAL_PAGE_OPTIONS.map((page) => (
                      <button key={page.value} type="button" onClick={() => togglePage(`portal:${page.value}`)} className={cn("rounded-full px-2.5 py-1 text-xs font-medium", form.selectedPages.includes(`portal:${page.value}`) ? "bg-emerald-800 text-white" : "bg-slate-100 text-slate-600")}>{page.label}</button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-800">Visitor frequency & dismissal</p>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><Label htmlFor="promo-trigger">When to show</Label>
                  <Select value={form.triggerType} onValueChange={(v) => setForm({ ...form, triggerType: v as PromotionInput["triggerType"] })}>
                    <SelectTrigger id="promo-trigger" className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="immediate">Immediately on visiting</SelectItem>
                      <SelectItem value="delay">After a delay</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {form.triggerType === "delay" ? <div><Label htmlFor="promo-delay">Delay (seconds)</Label><Input id="promo-delay" className="mt-1" type="number" min={0} value={form.delaySeconds} onChange={(e) => setForm({ ...form, delaySeconds: Math.max(0, Number(e.target.value) || 0) })} /></div> : null}
                <div><Label htmlFor="promo-freq">Frequency</Label>
                  <Select value={form.frequency} onValueChange={(v) => setForm({ ...form, frequency: v as PromotionInput["frequency"] })}>
                    <SelectTrigger id="promo-freq" className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>{FREQUENCY_OPTIONS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label htmlFor="promo-auto">Auto-dismiss after (seconds, 0 = off)</Label><Input id="promo-auto" className="mt-1" type="number" min={0} value={form.autoDismissSeconds} onChange={(e) => setForm({ ...form, autoDismissSeconds: Math.max(0, Number(e.target.value) || 0) })} /></div>
              </div>
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.showCloseButton} onChange={(e) => setForm({ ...form, showCloseButton: e.target.checked })} /> Show dismiss / close button</label>
            </div>
          </div>
          <DialogFooter className="sticky bottom-0 bg-white pt-2">
            <Button variant="outline" onClick={() => setPreview(draftToPromotion(form))}><Eye className="mr-1 h-4 w-4" /> Preview</Button>
            <Button variant="outline" disabled={saving} onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button disabled={saving} onClick={() => void save()} className="bg-emerald-700 hover:bg-emerald-800">{saving ? "Saving…" : editing ? "Save changes" : "Save campaign"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Live preview */}
      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-hidden p-0">
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>Campaign preview</DialogTitle>
            <DialogDescription>This is how visitors will see the promotion. Dismiss controls are active in this preview.</DialogDescription>
          </DialogHeader>
          <div className="flex max-h-[70dvh] justify-center overflow-auto bg-slate-900/90 p-4 sm:p-8">
            {preview ? <PromotionCreative promotion={preview} preview onDismiss={() => setPreview(null)} /> : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!pendingDelete} onOpenChange={(open) => { if (!open && !deleting) setPendingDelete(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete campaign</DialogTitle>
            <DialogDescription>Delete “{pendingDelete?.title}”? This removes the campaign and its analytics. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setPendingDelete(null)}>Cancel</Button>
            <Button disabled={deleting} onClick={() => void remove()} className="bg-rose-600 text-white hover:bg-rose-700">{deleting ? "Deleting…" : "Delete campaign"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
