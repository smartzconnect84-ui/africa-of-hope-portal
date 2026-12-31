import { useEffect, useRef, useState } from "react";
import type { CertificateView } from "@/aoh/lib/certificateBrand";
import { CERTIFICATE_PRINT_CSS } from "./certificateStyles";

/**
 * A4 landscape certificate rebuilt from real records in the approved official
 * layout: corner logo wedges, logo + institution name + address header with the
 * verification QR at top right, green certificate title, blackletter holder
 * name, completion wording, green-underlined award, date/award/duration row,
 * centered logo watermark, three signatories and motto/footer notice.
 * Nothing is painted from a reference image and no name is invented.
 */
export default function CertificateTemplate({
  view,
  qrDataUrl,
  className = "",
}: {
  view: CertificateView;
  qrDataUrl?: string | null;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [logoOk, setLogoOk] = useState(true);
  const revoked = view.status !== "Valid";
  const { branding } = view;

  useEffect(() => setLogoOk(true), [view.logoUrl]);

  // Long names and long award titles shrink instead of clipping the layout.
  const nameSize = view.holderName.length > 40 ? 3.4 : view.holderName.length > 28 ? 4.1 : 5.0;
  const awardSize = view.awardTitle.length > 56 ? 1.45 : view.awardTitle.length > 38 ? 1.75 : 2.2;
  const schoolLine = branding.descriptor.trim() || branding.institutionName.replace(branding.parentName, "").trim() || "SCHOOL OF PROFESSIONAL STUDIES";
  const signatories = branding.signatories.filter((s) => s.name.trim() || s.title.trim() || s.signatureUrl.trim());
  const logo = view.logoUrl && logoOk ? view.logoUrl : "";
  const watermarkUrl = (branding.watermarkUrl ?? "").trim();
  const parentName = branding.parentName.trim();
  const parentStyle = parentName.length > 30
    ? { fontSize: "2.8cqw", whiteSpace: "normal" as const, lineHeight: 1.02 }
    : { fontSize: `${parentName.length > 22 ? 3.35 : parentName.length > 18 ? 4.1 : 4.6}cqw` };

  return (
    <div
      ref={ref}
      className={`aoh-cert ${revoked ? "is-revoked" : ""} ${className}`}
      role="img"
      aria-label={`${view.certificateTitle} awarded to ${view.holderName} for ${view.awardTitle}, certificate ${view.serial}`}
    >
      <style>{CERTIFICATE_PRINT_CSS}</style>

      {/* Corner accents: green wedge with gold edge + small logo, mirrored bottom-right. */}
      <div className="aoh-cert-corner tl" aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <path d="M0 0 H200 L0 182 Z" fill="#16803C" />
          <path d="M200 0 L0 182" fill="none" stroke="#D4AF37" strokeWidth="7" />
          <path d="M188 0 L0 170" fill="none" stroke="#0F5F2E" strokeWidth="4" />
        </svg>
        {logo ? <img src={logo} alt="" /> : null}
      </div>
      <div className="aoh-cert-corner br" aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <path d="M0 0 H200 L0 182 Z" fill="#16803C" />
          <path d="M200 0 L0 182" fill="none" stroke="#D4AF37" strokeWidth="7" />
          <path d="M188 0 L0 170" fill="none" stroke="#0F5F2E" strokeWidth="4" />
        </svg>
        {logo ? <img src={logo} alt="" /> : null}
      </div>

      <div className="aoh-cert-frame">
        <div className="aoh-cert-inner" />

        {/* Faint watermark behind the body text: uploaded image, else logo and institution name. */}
        <div className="aoh-cert-watermark" aria-hidden="true">
          {watermarkUrl ? (
            <img src={watermarkUrl} alt="" className="aoh-cert-watermark-custom" />
          ) : (
            <>
              {logo ? <img src={logo} alt="" /> : null}
              {parentName ? <span>{parentName}</span> : null}
            </>
          )}
        </div>

        <header className="aoh-cert-head">
          <div className="aoh-cert-logo-wrap">
            {logo ? (
              <img src={logo} alt={branding.parentName} className="aoh-cert-logo" onError={() => setLogoOk(false)} />
            ) : (
              <span className="aoh-cert-logo-fallback" aria-hidden="true">AOH</span>
            )}
          </div>
          <div className="aoh-cert-names">
            <p className="aoh-cert-parent" style={parentStyle}>{branding.parentName}</p>
            <p className="aoh-cert-school">{schoolLine}</p>
            {branding.contactAddress.trim() ? <p className="aoh-cert-address">{branding.contactAddress.trim()}</p> : null}
          </div>
          <div className="aoh-cert-qr-wrap">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR code verifying certificate ${view.serial}`} className="aoh-cert-qr" />
            ) : (
              <span className="aoh-cert-qr empty" aria-hidden="true" />
            )}
            <span className="aoh-cert-qr-caption">{view.serial}</span>
          </div>
        </header>

        <h1 className="aoh-cert-title">{view.certificateTitle.toUpperCase()}</h1>

        <p className="aoh-cert-presented">{branding.presentationLine.toUpperCase()}</p>

        <p className="aoh-cert-name" style={{ fontSize: `${nameSize}cqw` }}>{view.holderName}</p>

        <p className="aoh-cert-line">{view.completionWording}</p>
        <p className="aoh-cert-award" style={{ fontSize: `${awardSize}cqw` }}><span>{view.awardTitle.toUpperCase()}</span></p>

        <ul className="aoh-cert-meta">
          {view.completionDate ? (
            <li>
              <span className="lbl">{branding.dateLabel || "Date of completion"}</span>
              <span className="val">{view.completionDate}</span>
            </li>
          ) : null}
          {view.award ? (
            <li>
              <span className="lbl">{branding.awardLabel || "Award classification"}</span>
              <span className="val">{view.award}</span>
            </li>
          ) : null}
          {view.durationDisplay ? (
            <li>
              <span className="lbl">{branding.durationLabel || "Course duration"}</span>
              <span className="val">{view.durationDisplay}</span>
            </li>
          ) : null}
        </ul>

        <div className="aoh-cert-signatures">
          {signatories.map((signatory) => {
            const hasImage = Boolean(signatory.signatureUrl.trim());
            return (
              <div className="aoh-cert-signature" key={signatory.id}>
                <span className="aoh-cert-signature-stage">
                  {hasImage ? (
                    <img src={signatory.signatureUrl} alt="" aria-hidden="true" className="aoh-cert-signature-image" />
                  ) : (
                    <span className="aoh-cert-signature-name">{signatory.name || "\u00a0"}</span>
                  )}
                </span>
                <span className="aoh-cert-signature-line" aria-hidden="true" />
                {hasImage ? <span className="aoh-cert-signature-name">{signatory.name || "\u00a0"}</span> : null}
                <span className="aoh-cert-signature-title">{signatory.title || "Authorised signatory"}</span>
                <span className="aoh-cert-signature-org">{branding.parentName}</span>
              </div>
            );
          })}
        </div>

        <footer className="aoh-cert-foot">
          {branding.motto.trim() ? <p className="aoh-cert-motto">{branding.motto.trim()}</p> : null}
          {view.reportNotice ? <p className="aoh-cert-notice">{view.reportNotice}</p> : null}
        </footer>

        {revoked && (
          <div className="aoh-cert-revoked" aria-hidden="true">
            <span>REVOKED</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Imperative print of one certificate only, so the portal chrome never reaches the paper. */
export function printCertificate(markup: string, title: string): boolean {
  const win = window.open("", "_blank", "width=1180,height=880");
  if (!win) return false;
  const safeTitle = title.replace(/[&<>"]/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;",
  );
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title>
    <style>@page{size:A4 landscape;margin:0}html,body{margin:0;padding:0;background:#fff}
    .aoh-cert{width:297mm;height:210mm;min-height:210mm;box-shadow:none !important;border-radius:0 !important}
    ${CERTIFICATE_PRINT_CSS}</style></head><body>${markup}</body></html>`);
  win.document.close();
  win.focus();
  win.print();
  return true;
}
