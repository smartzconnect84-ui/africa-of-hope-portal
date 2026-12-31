import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useApp } from "@/aoh/context/AppContext";
import { certificateBrandingFrom } from "@/aoh/lib/certificateBrand";
import type { CertificateBranding, CertificateSignatory } from "@/aoh/types";
import { Area, Field, ImageBox, genId } from "../CmsPrimitives";
import { Button } from "@/aoh/components/ui/button";

/**
 * In-studio editor for the certificate template: logo, wording, contact details
 * and the three signature slots. Changes are saved to the shared certificate
 * settings so every certificate issued afterwards prints the new design.
 */
export default function CertificateSettingsEditor({ onSaved }: { onSaved?: () => void }) {
  const { state, saveCertificateBranding } = useApp();
  const liveCert = certificateBrandingFrom(state.websiteSettings);
  const liveLogo = state.websiteSettings.logos?.certificate || state.websiteSettings.logoUrl || "";
  const [draft, setDraft] = useState<CertificateBranding>(liveCert);
  const [logo, setLogo] = useState(liveLogo);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Pull in published changes from another admin as long as this editor has no unsaved edits.
  useEffect(() => {
    if (dirty) return;
    setDraft(certificateBrandingFrom(state.websiteSettings));
    setLogo(state.websiteSettings.logos?.certificate || state.websiteSettings.logoUrl || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.websiteSettings]);

  const patch = (fields: Partial<CertificateBranding>) => {
    setDraft((d) => ({ ...d, ...fields }));
    setDirty(true);
  };
  const setSignatory = (id: string, fields: Partial<CertificateSignatory>) => {
    patch({ signatories: draft.signatories.map((s) => (s.id === id ? { ...s, ...fields } : s)) });
  };
  const addSignatory = () => {
    if (draft.signatories.length >= 3) return;
    patch({
      signatories: [
        ...draft.signatories,
        { id: genId("signatory"), name: "", title: "", signatureUrl: "" },
      ],
    });
  };
  const removeSignatory = (id: string) => {
    if (!window.confirm("Remove this signature slot from the certificate?")) return;
    patch({ signatories: draft.signatories.filter((s) => s.id !== id) });
  };

  const discard = () => {
    setDraft(liveCert);
    setLogo(liveLogo);
    setDirty(false);
    toast("Certificate design changes discarded.");
  };

  const save = async () => {
    setSaving(true);
    try {
      const error = await saveCertificateBranding(draft, logo);
      if (error) throw new Error(error);
      setDirty(false);
      toast.success("Certificate design saved. New certificates and downloads use it now.");
      onSaved?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The certificate design could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        <p className="text-xs leading-5 text-emerald-950">
          Edit the logo, wording and signatories, then save. These details print on the certificate for the course being
          issued. You can change them again before any issue.
        </p>
        <div className="flex items-center gap-2">
          {dirty && <span className="inline-flex h-9 items-center rounded-lg bg-amber-100 px-3 text-xs font-semibold text-amber-800">Unsaved changes</span>}
          <Button type="button" variant="outline" size="sm" onClick={discard} disabled={!dirty || saving}>
            <RotateCcw className="mr-1.5 h-4 w-4" /> Discard
          </Button>
          <Button type="button" size="sm" onClick={() => void save()} disabled={!dirty || saving} className="bg-emerald-700 hover:bg-emerald-800">
            <Save className="mr-1.5 h-4 w-4" /> {saving ? "Saving…" : "Save certificate design"}
          </Button>
        </div>
      </div>

      <div className="grid gap-4">
        <h3 className="text-sm font-semibold text-slate-900">Header &amp; wording</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Parent organisation" value={draft.parentName} onChange={(parentName) => patch({ parentName })} />
          <Field label="Institution name" value={draft.institutionName} onChange={(institutionName) => patch({ institutionName })} />
          <Field label="School line under the name" value={draft.descriptor} onChange={(descriptor) => patch({ descriptor })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Motto" value={draft.motto} onChange={(motto) => patch({ motto })} />
          <Field label="Presentation line" value={draft.presentationLine} onChange={(presentationLine) => patch({ presentationLine })} />
        </div>
        <Area
          label="Completion wording (course-based)"
          value={draft.completionLine}
          onChange={(completionLine) => patch({ completionLine })}
          rows={3}
        />
        <Field
          label="Awarding line (used when the completion wording is blank)"
          value={draft.awardingLine}
          onChange={(awardingLine) => patch({ awardingLine })}
        />
        <p className="text-[11px] leading-4 text-slate-500">
          Tokens fill in from the course being issued: <b>{"{course}"}</b> course title, <b>{"{duration}"}</b> e.g. 13-week,{" "}
          <b>{"{award}"}</b> generated award name, <b>{"{institution}"}</b>, <b>{"{type}"}</b> certificate type, <b>{"{honors}"}</b>{" "}
          award classification. The award name itself is generated from the course and certificate type.
        </p>
      </div>

      <div className="grid gap-4 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Logo &amp; watermark</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <ImageBox label="Certificate logo" folder="certificate/logo" value={logo} onChange={(value) => { setLogo(value); setDirty(true); }} />
          <ImageBox
            label="Certificate watermark image"
            folder="certificate/watermark"
            value={draft.watermarkUrl ?? ""}
            onChange={(watermarkUrl) => patch({ watermarkUrl })}
          />
        </div>
        <p className="text-[11px] leading-4 text-slate-500">
          Upload a watermark image to print it faintly behind the certificate text. Leave it blank to use the logo and
          institution name watermark.
        </p>
      </div>

      <div className="grid gap-4 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Signatures</h3>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
              Each slot prints the signature image (if any), the name, the rule, the title and the organisation. Up to three
              signatories.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addSignatory} disabled={draft.signatories.length >= 3}>
            <Plus className="mr-1.5 h-4 w-4" /> Add signatory ({draft.signatories.length}/3)
          </Button>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {draft.signatories.map((signatory, index) => (
            <div key={signatory.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Signatory {index + 1}</p>
                {draft.signatories.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeSignatory(signatory.id)}
                    className="grid h-8 w-8 place-items-center rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                    aria-label={`Remove signatory ${index + 1}`}
                    title="Remove signatory"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Field label="Full name" value={signatory.name} onChange={(name) => setSignatory(signatory.id, { name })} />
              <Field label="Official title" value={signatory.title} onChange={(title) => setSignatory(signatory.id, { title })} />
              <ImageBox
                label="Signature image"
                folder={`certificate/signature-${index + 1}`}
                value={signatory.signatureUrl}
                onChange={(signatureUrl) => setSignatory(signatory.id, { signatureUrl })}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Field labels</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Completion date label" value={draft.dateLabel} onChange={(dateLabel) => patch({ dateLabel })} />
          <Field label="Certificate ID label" value={draft.serialLabel} onChange={(serialLabel) => patch({ serialLabel })} />
          <Field label="Course duration label" value={draft.durationLabel} onChange={(durationLabel) => patch({ durationLabel })} />
          <Field label="Award classification label" value={draft.awardLabel} onChange={(awardLabel) => patch({ awardLabel })} />
        </div>
      </div>

      <div className="grid gap-4 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">Footer &amp; contact details</h3>
        <Area
          label="Alteration / fraud notice"
          value={draft.reportNotice}
          onChange={(reportNotice) => patch({ reportNotice })}
          rows={2}
        />
        <p className="text-[11px] leading-4 text-slate-500">
          Tokens: <b>{"{verifyUrl}"}</b> public verification address, <b>{"{email}"}</b>, <b>{"{phone}"}</b>, <b>{"{website}"}</b>,{" "}
          <b>{"{address}"}</b>. Blank contact fields are left out.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Website" value={draft.websiteUrl} onChange={(websiteUrl) => patch({ websiteUrl })} />
          <Field label="Public verification address" value={draft.verificationBaseUrl} placeholder="https://www.africaofhopelr.org/verify" onChange={(verificationBaseUrl) => patch({ verificationBaseUrl })} />
          <Field label="Official email" value={draft.contactEmail} onChange={(contactEmail) => patch({ contactEmail })} />
          <Field label="Telephone / WhatsApp" value={draft.contactPhone} onChange={(contactPhone) => patch({ contactPhone })} />
        </div>
        <Field label="Address line under the notice" value={draft.contactAddress} onChange={(contactAddress) => patch({ contactAddress })} />
      </div>
    </div>
  );
}
