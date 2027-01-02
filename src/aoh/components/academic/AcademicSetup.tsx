import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays, CheckCircle2, Copy, Loader2, Pencil, Plus, Power, RefreshCw, Save, Send, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { usePermissions } from "@/aoh/hooks/usePermission";
import { Button } from "@/aoh/components/ui/button";
import { Input } from "@/aoh/components/ui/input";
import { Label } from "@/aoh/components/ui/label";
import { Textarea } from "@/aoh/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/aoh/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/aoh/components/ui/dialog";
import { EmptyState, SectionHeader, panelClass } from "../Navigation";
import { cn } from "@/aoh/lib/utils";
import {
  DEFAULT_POLICY_BANDS, DEFAULT_POLICY_COMPONENTS, POLICY_STATUS_LABELS,
  deleteAcademicSession, deleteReportingPeriod, formatLongDate, listAcademicSessions, listGradingPolicies,
  listReportingPeriods, saveAcademicSession, saveGradingPolicy, saveReportingPeriod,
  setGradingPolicyStatus,
  type AcademicSession, type GradingPolicy, type PolicyStatus, type ReportingPeriod,
} from "@/aoh/lib/gradeManagement";

interface EditablePolicyComponent {
  key: string;
  name: string;
  max_points: string;
  sort_order?: number;
}
interface EditablePolicyBand {
  grade: string;
  min_percent: string;
  max_percent: string;
  remark: string;
}
interface PolicyForm {
  id: string | null;
  name: string;
  description: string;
  pass_mark: string;
  components: EditablePolicyComponent[];
  bands: EditablePolicyBand[];
}

interface SessionForm {
  id?: string;
  name: string;
  start_date: string;
  end_date: string;
  status: AcademicSession["status"];
}

interface PeriodForm {
  id?: string;
  session_id: string;
  name: string;
  sequence: string;
  start_date: string;
  end_date: string;
  status: ReportingPeriod["status"];
}

function todayPlus(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function newPolicyForm(): PolicyForm {
  return {
    id: null,
    name: "New Grading Policy",
    description: "",
    pass_mark: "50",
    components: DEFAULT_POLICY_COMPONENTS.map((component) => ({ ...component, max_points: String(component.max_points) })),
    bands: DEFAULT_POLICY_BANDS.map((band) => ({
      ...band,
      min_percent: String(band.min_percent),
      max_percent: String(band.max_percent),
    })),
  };
}

function policyToForm(policy: GradingPolicy, asCopy: boolean): PolicyForm {
  const components: EditablePolicyComponent[] = (policy.grading_components ?? []).map((component) => ({
    key: component.component_key,
    name: component.name,
    max_points: String(component.max_points),
    sort_order: component.sort_order,
  }));
  const bands: EditablePolicyBand[] = (policy.grading_bands ?? []).map((band) => ({
    grade: band.grade,
    min_percent: String(band.min_percent),
    max_percent: String(band.max_percent),
    remark: band.remark,
  }));
  return {
    id: asCopy ? null : policy.id,
    name: asCopy ? `${policy.name} (new version)` : policy.name,
    description: policy.description ?? "",
    pass_mark: String(policy.pass_mark),
    components: components.length > 0
      ? components
      : DEFAULT_POLICY_COMPONENTS.map((component) => ({ ...component, max_points: String(component.max_points) })),
    bands: bands.length > 0
      ? bands
      : DEFAULT_POLICY_BANDS.map((band) => ({
        ...band,
        min_percent: String(band.min_percent),
        max_percent: String(band.max_percent),
      })),
  };
}

function validatePolicyForm(form: PolicyForm): string | null {
  if (form.name.trim().length < 2) return "Enter a policy name.";
  const passMark = Number(form.pass_mark);
  if (!Number.isFinite(passMark) || passMark < 0 || passMark > 100) return "Pass mark must be between 0 and 100.";
  if (form.components.length === 0) return "Add at least one assessment component.";
  const seenKeys = new Set<string>();
  let total = 0;
  for (const component of form.components) {
    const key = component.key.trim().toLowerCase();
    if (!/^[a-z0-9_]{2,40}$/.test(key)) return `Component key "${component.key}" must use 2–40 lowercase letters, numbers, or underscores.`;
    if (seenKeys.has(key)) return `Component key "${key}" is repeated.`;
    seenKeys.add(key);
    if (!component.name.trim()) return "Every component needs a name.";
    const max = Number(component.max_points);
    if (!Number.isFinite(max) || max <= 0) return `Maximum points for ${component.name || "component"} must be greater than zero.`;
    total += max;
  }
  if (Math.abs(total - 100) > 0.001) return `Component maximum points must total exactly 100 (currently ${total}).`;
  if (form.bands.length === 0) return "Add the approved grading scale.";
  const bands = [...form.bands]
    .map((band) => ({
      grade: band.grade.trim(),
      min: Number(band.min_percent),
      max: Number(band.max_percent),
      remark: band.remark.trim(),
    }))
    .sort((a, b) => a.min - b.min);
  let previousMax: number | null = null;
  const grades = new Set<string>();
  for (const band of bands) {
    if (!band.grade) return "Every grading band needs a grade label.";
    if (grades.has(band.grade)) return `Grade label "${band.grade}" is repeated.`;
    grades.add(band.grade);
    if (!band.remark) return `Band ${band.grade} needs a remark.`;
    if (!Number.isFinite(band.min) || !Number.isFinite(band.max) || band.min < 0 || band.max > 100 || band.max <= band.min) {
      return `Band ${band.grade} needs a valid percentage range between 0 and 100.`;
    }
    if (previousMax === null) {
      if (Math.abs(band.min) > 0.001) return "The grading scale must start at 0%.";
    } else {
      if (band.min <= previousMax) return `Bands overlap at ${band.grade}.`;
      if (band.min - previousMax > 0.011) return `There is a gap before ${band.grade}. Use .99 upper bounds (for example 0–39.99, 40–49.99).`;
    }
    previousMax = band.max;
  }
  if (previousMax === null || Math.abs(previousMax - 100) > 0.001) return "The grading scale must end at 100%.";
  return null;
}

function policyTone(status: PolicyStatus): string {
  switch (status) {
    case "draft": return "bg-slate-100 text-slate-700";
    case "submitted": return "bg-sky-100 text-sky-800";
    case "approved": return "bg-violet-100 text-violet-800";
    case "active": return "bg-emerald-100 text-emerald-800";
    case "inactive": return "bg-slate-200 text-slate-600";
  }
}

function StatusPill({ status }: { status: PolicyStatus }) {
  return (
    <span className={cn("inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold", policyTone(status))}>
      {POLICY_STATUS_LABELS[status]}
    </span>
  );
}

function PolicyEditor({
  open, form, setForm, onClose, onSaved,
}: {
  open: boolean;
  form: PolicyForm;
  setForm: (updater: (prev: PolicyForm) => PolicyForm) => void;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const validation = validatePolicyForm(form);
  const total = form.components.reduce((sum, component) => sum + (Number(component.max_points) || 0), 0);

  const updateComponent = (index: number, patch: Partial<PolicyForm["components"][number]>) => {
    setForm((prev) => ({
      ...prev,
      components: prev.components.map((component, i) => (i === index ? { ...component, ...patch } : component)),
    }));
  };
  const updateBand = (index: number, patch: Partial<PolicyForm["bands"][number]>) => {
    setForm((prev) => ({
      ...prev,
      bands: prev.bands.map((band, i) => (i === index ? { ...band, ...patch } : band)),
    }));
  };

  const save = async () => {
    if (validation) { toast.error(validation); return; }
    setSaving(true);
    try {
      await saveGradingPolicy({
        id: form.id,
        name: form.name,
        description: form.description,
        pass_mark: Number(form.pass_mark),
        components: form.components.map((component, index) => ({
          key: component.key.trim().toLowerCase(),
          name: component.name.trim(),
          max_points: Number(component.max_points),
          sort_order: index + 1,
        })),
        bands: [...form.bands]
          .map((band) => ({
            grade: band.grade.trim(),
            min_percent: Number(band.min_percent),
            max_percent: Number(band.max_percent),
            remark: band.remark.trim(),
          }))
          .sort((a, b) => a.min_percent - b.min_percent),
      });
      toast.success("Grading policy saved as draft.");
      await onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the grading policy.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] max-w-4xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{form.id ? "Edit draft grading policy" : "New grading policy version"}</DialogTitle>
          <DialogDescription>
            An administrator must submit, approve, and activate the policy before instructors can use it. Approved and issued grade sheets keep their own policy snapshot.
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-4">
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <Label htmlFor="policy-name">Policy name</Label>
              <Input id="policy-name" value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} maxLength={120} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="policy-pass">Pass mark (%)</Label>
              <Input id="policy-pass" type="number" min="0" max="100" step="0.01" value={form.pass_mark} onChange={(event) => setForm((prev) => ({ ...prev, pass_mark: event.target.value }))} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="policy-description">Description (optional)</Label>
            <Textarea id="policy-description" rows={2} value={form.description} onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))} maxLength={500} />
          </div>

          <section aria-label="Assessment components">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Assessment Components</h3>
                <p className="text-xs text-slate-500">
                  Starting official structure: 8 components. Maximum points total:{" "}
                  <strong className={Math.abs(total - 100) <= 0.001 ? "text-emerald-700" : "text-rose-600"}>{total}</strong> / 100.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setForm((prev) => ({
                  ...prev,
                  components: [...prev.components, { key: `component_${prev.components.length + 1}`, name: "", max_points: "1", sort_order: prev.components.length + 1 }],
                }))}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Component
              </Button>
            </div>
            <div className="space-y-2">
              {form.components.map((component, index) => (
                <div key={`${component.key}-${index}`} className="grid min-w-0 grid-cols-12 gap-2 rounded-lg border border-slate-200 p-2">
                  <div className="col-span-12 space-y-1 sm:col-span-3">
                    <Label className="text-[10px]">Key</Label>
                    <Input value={component.key} onChange={(event) => updateComponent(index, { key: event.target.value })} className="h-8 font-mono text-xs" maxLength={40} />
                  </div>
                  <div className="col-span-12 space-y-1 sm:col-span-6">
                    <Label className="text-[10px]">Component name</Label>
                    <Input value={component.name} onChange={(event) => updateComponent(index, { name: event.target.value })} className="h-8 text-xs" maxLength={120} />
                  </div>
                  <div className="col-span-8 space-y-1 sm:col-span-2">
                    <Label className="text-[10px]">Max points</Label>
                    <Input type="number" min="0.01" step="0.01" value={component.max_points} onChange={(event) => updateComponent(index, { max_points: event.target.value })} className="h-8 text-xs" />
                  </div>
                  <div className="col-span-4 flex items-end justify-end sm:col-span-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${component.name || "component"}`}
                      disabled={form.components.length <= 1}
                      onClick={() => setForm((prev) => ({ ...prev, components: prev.components.filter((_, i) => i !== index) }))}
                      className="h-8 px-2 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section aria-label="Approved grading scale">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Approved Grading Scale</h3>
                <p className="text-xs text-slate-500">Bands must cover 0–100 without overlaps or gaps. Use .99 upper bounds so decimal scores fall in a band (e.g. 0–39.99, 40–49.99).</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setForm((prev) => ({
                  ...prev,
                  bands: [...prev.bands, { grade: "", min_percent: "0", max_percent: "100", remark: "" }],
                }))}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Band
              </Button>
            </div>
            <div className="space-y-2">
              {form.bands.map((band, index) => (
                <div key={index} className="grid min-w-0 grid-cols-12 gap-2 rounded-lg border border-slate-200 p-2">
                  <div className="col-span-4 space-y-1 sm:col-span-2">
                    <Label className="text-[10px]">Grade</Label>
                    <Input value={band.grade} onChange={(event) => updateBand(index, { grade: event.target.value })} className="h-8 text-xs" maxLength={12} />
                  </div>
                  <div className="col-span-4 space-y-1 sm:col-span-2">
                    <Label className="text-[10px]">Min %</Label>
                    <Input type="number" step="0.01" min="0" max="100" value={band.min_percent} onChange={(event) => updateBand(index, { min_percent: event.target.value })} className="h-8 text-xs" />
                  </div>
                  <div className="col-span-4 space-y-1 sm:col-span-2">
                    <Label className="text-[10px]">Max %</Label>
                    <Input type="number" step="0.01" min="0" max="100" value={band.max_percent} onChange={(event) => updateBand(index, { max_percent: event.target.value })} className="h-8 text-xs" />
                  </div>
                  <div className="col-span-10 space-y-1 sm:col-span-5">
                    <Label className="text-[10px]">Remark</Label>
                    <Input value={band.remark} onChange={(event) => updateBand(index, { remark: event.target.value })} className="h-8 text-xs" maxLength={160} />
                  </div>
                  <div className="col-span-2 flex items-end justify-end sm:col-span-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Remove grading band"
                      disabled={form.bands.length <= 1}
                      onClick={() => setForm((prev) => ({ ...prev, bands: prev.bands.filter((_, i) => i !== index) }))}
                      className="h-8 px-2 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {validation && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{validation}</p>
          )}
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={saving || !!validation} onClick={() => void save()}>
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />} Save draft policy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AcademicSetup() {
  const { can } = usePermissions();
  const canConfigure = can("grades.configure");
  const canApprove = can("grades.approve");
  const [policies, setPolicies] = useState<GradingPolicy[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [periods, setPeriods] = useState<ReportingPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [policyForm, setPolicyForm] = useState<PolicyForm | null>(null);
  const [busyPolicyId, setBusyPolicyId] = useState<string | null>(null);
  const [sessionForm, setSessionForm] = useState<SessionForm | null>(null);
  const [periodForm, setPeriodForm] = useState<PeriodForm | null>(null);
  const [savingSetup, setSavingSetup] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [policyRows, sessionRows, periodRows] = await Promise.all([
        listGradingPolicies(), listAcademicSessions(), listReportingPeriods(),
      ]);
      setPolicies(policyRows);
      setSessions(sessionRows);
      setPeriods(periodRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load academic setup.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const activePolicy = useMemo(() => policies.find((policy) => policy.status === "active") ?? null, [policies]);

  const changePolicyStatus = async (policy: GradingPolicy, status: PolicyStatus) => {
    setBusyPolicyId(policy.id);
    try {
      await setGradingPolicyStatus(policy.id, status);
      toast.success(`Policy marked ${POLICY_STATUS_LABELS[status].toLowerCase()}.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the policy status.");
    } finally {
      setBusyPolicyId(null);
    }
  };

  const saveSession = async () => {
    if (!sessionForm) return;
    if (sessionForm.name.trim().length < 2) { toast.error("Enter a session name."); return; }
    if (!sessionForm.start_date || !sessionForm.end_date) { toast.error("Choose the session start and end dates."); return; }
    if (sessionForm.end_date < sessionForm.start_date) { toast.error("The end date must be on or after the start date."); return; }
    setSavingSetup(true);
    try {
      await saveAcademicSession({
        id: sessionForm.id,
        name: sessionForm.name.trim(),
        start_date: sessionForm.start_date,
        end_date: sessionForm.end_date,
        status: sessionForm.status,
      });
      toast.success(sessionForm.id ? "Academic session updated." : "Academic session added.");
      setSessionForm(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the academic session.");
    } finally {
      setSavingSetup(false);
    }
  };

  const removeSession = async (session: AcademicSession) => {
    if (!window.confirm(`Delete academic session "${session.name}" and its reporting periods? This cannot be undone.`)) return;
    try {
      await deleteAcademicSession(session.id);
      toast.success("Academic session deleted.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the academic session.");
    }
  };

  const savePeriod = async () => {
    if (!periodForm) return;
    if (!periodForm.session_id) { toast.error("Choose the academic session."); return; }
    if (periodForm.name.trim().length < 2) { toast.error("Enter a reporting period name."); return; }
    if (!periodForm.start_date || !periodForm.end_date) { toast.error("Choose the period start and end dates."); return; }
    if (periodForm.end_date < periodForm.start_date) { toast.error("The end date must be on or after the start date."); return; }
    const sequence = Number(periodForm.sequence);
    if (!Number.isFinite(sequence) || sequence < 1) { toast.error("Enter a valid sequence number."); return; }
    setSavingSetup(true);
    try {
      await saveReportingPeriod({
        id: periodForm.id,
        session_id: periodForm.session_id,
        name: periodForm.name.trim(),
        sequence,
        start_date: periodForm.start_date,
        end_date: periodForm.end_date,
        status: periodForm.status,
      });
      toast.success(periodForm.id ? "Reporting period updated." : "Reporting period added.");
      setPeriodForm(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the reporting period.");
    } finally {
      setSavingSetup(false);
    }
  };

  const removePeriod = async (period: ReportingPeriod) => {
    if (!window.confirm(`Delete reporting period "${period.name}"?`)) return;
    try {
      await deleteReportingPeriod(period.id);
      toast.success("Reporting period deleted.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the reporting period.");
    }
  };

  if (loading) {
    return <div className="grid min-h-[25vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-emerald-700" /></div>;
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Academic Setup"
        subtitle="Manage approved grading policies, academic sessions, and reporting periods. Configuration only — no student results are created here."
        action={<Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>}
      />
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="Grading policies">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">Grading Policies</h3>
            <p className="text-xs text-slate-500">
              Active policy: <strong>{activePolicy ? `${activePolicy.name} (v${activePolicy.version})` : "None"}</strong>. Policies become official only after Admin approval and activation.
            </p>
          </div>
          {canConfigure && (
            <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => setPolicyForm(newPolicyForm())}>
              <Plus className="mr-1.5 h-4 w-4" /> New Policy
            </Button>
          )}
        </div>
        {policies.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No grading policy yet" hint="Create and activate a 100-point grading policy before instructors open grade sheets." />
        ) : (
          <div className="space-y-3">
            {policies.map((policy) => {
              const components = policy.grading_components ?? [];
              const total = components.reduce((sum, component) => sum + Number(component.max_points), 0);
              return (
                <article key={policy.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-56">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="break-words text-sm font-bold text-slate-900">{policy.name}</h4>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">v{policy.version}</span>
                        <StatusPill status={policy.status} />
                      </div>
                      {policy.description && <p className="mt-1 break-words text-xs text-slate-500">{policy.description}</p>}
                      <p className="mt-1 break-words text-[11px] text-slate-500">
                        Pass mark {policy.pass_mark}% · {components.length} components totaling {total} points · {policy.grading_bands?.length ?? 0} grade bands
                        {policy.approved_at ? ` · Approved ${formatLongDate(policy.approved_at)}` : ""}
                        {policy.activated_at ? ` · Activated ${formatLongDate(policy.activated_at)}` : ""}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {components.map((component) => (
                          <span key={component.id} className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-900">
                            {component.name} · {Number(component.max_points)}
                          </span>
                        ))}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {(policy.grading_bands ?? []).map((band) => (
                          <span key={band.id} className="rounded-md bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600">
                            {band.grade}: {Number(band.min_percent)}–{Number(band.max_percent)}% ({band.remark})
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {policy.status === "draft" && canConfigure && (
                        <Button variant="outline" size="sm" onClick={() => setPolicyForm(policyToForm(policy, false))}>
                          <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                        </Button>
                      )}
                      {policy.status === "draft" && (
                        <Button variant="outline" size="sm" disabled={busyPolicyId === policy.id} onClick={() => void changePolicyStatus(policy, "submitted")}>
                          <Send className="mr-1 h-3.5 w-3.5" /> Submit for Approval
                        </Button>
                      )}
                      {policy.status === "submitted" && canApprove && (
                        <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={busyPolicyId === policy.id} onClick={() => void changePolicyStatus(policy, "approved")}>
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve Policy
                        </Button>
                      )}
                      {policy.status === "approved" && canApprove && (
                        <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={busyPolicyId === policy.id} onClick={() => void changePolicyStatus(policy, "active")}>
                          <Power className="mr-1 h-3.5 w-3.5" /> Approve &amp; Activate
                        </Button>
                      )}
                      {policy.status === "active" && canApprove && (
                        <Button variant="outline" size="sm" disabled={busyPolicyId === policy.id} onClick={() => void changePolicyStatus(policy, "inactive")}>
                          <Power className="mr-1 h-3.5 w-3.5" /> Deactivate
                        </Button>
                      )}
                      {canConfigure && policy.status !== "draft" && (
                        <Button variant="outline" size="sm" onClick={() => setPolicyForm(policyToForm(policy, true))}>
                          <Copy className="mr-1 h-3.5 w-3.5" /> New Version
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className={cn(panelClass, "p-4 sm:p-5")} aria-label="Academic sessions and reporting periods">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">Academic Sessions &amp; Reporting Periods</h3>
            <p className="text-xs text-slate-500">Open grade sheets against a session and one of its reporting periods.</p>
          </div>
          {canConfigure && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSessionForm({ name: "", start_date: todayPlus(0), end_date: todayPlus(120), status: "planned" })}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Academic Session
              </Button>
              {sessions.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPeriodForm({
                    session_id: sessions[0]?.id ?? "",
                    name: "",
                    sequence: String((periods.filter((period) => period.session_id === sessions[0]?.id).length ?? 0) + 1),
                    start_date: todayPlus(0),
                    end_date: todayPlus(30),
                    status: "planned",
                  })}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> Reporting Period
                </Button>
              )}
            </div>
          )}
        </div>
        {sessions.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No academic sessions yet" hint="Create an academic session and at least one reporting period before opening grade sheets." />
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => {
              const sessionPeriods = periods.filter((period) => period.session_id === session.id);
              return (
                <article key={session.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="break-words text-sm font-bold text-slate-900">{session.name}</h4>
                        <span className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          session.status === "active" ? "bg-emerald-100 text-emerald-800" : session.status === "closed" ? "bg-slate-200 text-slate-600" : "bg-amber-100 text-amber-900",
                        )}>
                          {session.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {formatLongDate(session.start_date)} – {formatLongDate(session.end_date)} · {sessionPeriods.length} reporting period(s)
                      </p>
                    </div>
                    {canConfigure && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPeriodForm({
                            session_id: session.id,
                            name: "",
                            sequence: String(sessionPeriods.length + 1),
                            start_date: session.start_date,
                            end_date: session.end_date,
                            status: "planned",
                          })}
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" /> Period
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSessionForm({
                            id: session.id, name: session.name, start_date: session.start_date,
                            end_date: session.end_date, status: session.status,
                          })}
                        >
                          <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button variant="outline" size="sm" className="text-rose-600 hover:bg-rose-50" onClick={() => void removeSession(session)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                  {sessionPeriods.length === 0 ? (
                    <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">No reporting periods yet.</p>
                  ) : (
                    <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                      {sessionPeriods.map((period) => (
                        <div key={period.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
                          <div className="min-w-0">
                            <p className="break-words text-xs font-semibold text-slate-900">{period.sequence}. {period.name}</p>
                            <p className="text-[10px] text-slate-500">
                              {formatLongDate(period.start_date)} – {formatLongDate(period.end_date)} · {period.status}
                            </p>
                          </div>
                          {canConfigure && (
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Edit ${period.name}`}
                                className="h-8 px-2"
                                onClick={() => setPeriodForm({
                                  id: period.id, session_id: period.session_id, name: period.name,
                                  sequence: String(period.sequence), start_date: period.start_date,
                                  end_date: period.end_date, status: period.status,
                                })}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Delete ${period.name}`}
                                className="h-8 px-2 text-rose-600 hover:bg-rose-50"
                                onClick={() => void removePeriod(period)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {policyForm && (
        <PolicyEditor
          open={!!policyForm}
          form={policyForm}
          setForm={(updater) => setPolicyForm((prev) => (prev ? updater(prev) : prev))}
          onClose={() => setPolicyForm(null)}
          onSaved={load}
        />
      )}

      <Dialog open={!!sessionForm} onOpenChange={(open) => { if (!open) setSessionForm(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{sessionForm?.id ? "Edit academic session" : "Add academic session"}</DialogTitle>
            <DialogDescription>Academic sessions group reporting periods, such as a term, semester, or training year.</DialogDescription>
          </DialogHeader>
          {sessionForm && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="session-name">Session name</Label>
                <Input id="session-name" value={sessionForm.name} onChange={(event) => setSessionForm((prev) => prev ? { ...prev, name: event.target.value } : prev)} placeholder="e.g. 2027/2028 Academic Year" maxLength={120} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="session-start">Start date</Label>
                  <Input id="session-start" type="date" value={sessionForm.start_date} onChange={(event) => setSessionForm((prev) => prev ? { ...prev, start_date: event.target.value } : prev)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="session-end">End date</Label>
                  <Input id="session-end" type="date" value={sessionForm.end_date} onChange={(event) => setSessionForm((prev) => prev ? { ...prev, end_date: event.target.value } : prev)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={sessionForm.status} onValueChange={(value) => setSessionForm((prev) => prev ? { ...prev, status: value as SessionForm["status"] } : prev)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="planned">Planned</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setSessionForm(null)} disabled={savingSetup}>Cancel</Button>
            <Button className="bg-emerald-700 hover:bg-emerald-800" onClick={() => void saveSession()} disabled={savingSetup}>
              {savingSetup ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />} Save session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!periodForm} onOpenChange={(open) => { if (!open) setPeriodForm(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{periodForm?.id ? "Edit reporting period" : "Add reporting period"}</DialogTitle>
            <DialogDescription>A reporting period is the period shown on the official report card, such as Term 1 or Mid-Term.</DialogDescription>
          </DialogHeader>
          {periodForm && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Academic session</Label>
                <Select value={periodForm.session_id} onValueChange={(value) => setPeriodForm((prev) => prev ? { ...prev, session_id: value } : prev)}>
                  <SelectTrigger><SelectValue placeholder="Select session" /></SelectTrigger>
                  <SelectContent>
                    {sessions.map((session) => (<SelectItem key={session.id} value={session.id}>{session.name}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="period-name">Period name</Label>
                  <Input id="period-name" value={periodForm.name} onChange={(event) => setPeriodForm((prev) => prev ? { ...prev, name: event.target.value } : prev)} placeholder="e.g. Term 1" maxLength={120} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="period-sequence">Sequence</Label>
                  <Input id="period-sequence" type="number" min="1" value={periodForm.sequence} onChange={(event) => setPeriodForm((prev) => prev ? { ...prev, sequence: event.target.value } : prev)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="period-start">Start date</Label>
                  <Input id="period-start" type="date" value={periodForm.start_date} onChange={(event) => setPeriodForm((prev) => prev ? { ...prev, start_date: event.target.value } : prev)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="period-end">End date</Label>
                  <Input id="period-end" type="date" value={periodForm.end_date} onChange={(event) => setPeriodForm((prev) => prev ? { ...prev, end_date: event.target.value } : prev)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={periodForm.status} onValueChange={(value) => setPeriodForm((prev) => prev ? { ...prev, status: value as PeriodForm["status"] } : prev)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="planned">Planned</SelectItem>
                    <SelectItem value="open">Open</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setPeriodForm(null)} disabled={savingSetup}>Cancel</Button>
            <Button className="bg-emerald-700 hover:bg-emerald-800" onClick={() => void savePeriod()} disabled={savingSetup}>
              {savingSetup ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />} Save period
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
