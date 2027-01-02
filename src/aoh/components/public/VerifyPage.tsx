import { ShieldCheck } from "lucide-react";
import { VerificationPortal } from "@/aoh/components/CertificateVerification";
import { useApp } from "@/aoh/context/AppContext";
import { StaticPageHero } from "./PageImage";
import { publicPageImage } from "@/aoh/lib/publicPages";

/**
 * Public certificate verification page. A printed QR code or shared link opens
 * `/verify?serial=…`, so the serial is looked up in the live institutional
 * register as soon as the page mounts. The uploaded page image is a static,
 * full-screen background (it never slides).
 */
export default function VerifyPage({
  serial,
  reportId = null,
  code = null,
}: {
  serial: string | null;
  reportId?: string | null;
  code?: string | null;
}) {
  const { state } = useApp();
  return (
    <StaticPageHero
      image={publicPageImage(state.websiteSettings, "verify")}
      alt="Verify a certificate or report card"
      eyebrow="Verification"
      title="Verify a certificate or report card"
      description="Enter a certificate serial number, or the Report ID and Verification Code on an official report card, to check it against the live institutional register."
    >
      <div className="max-w-4xl">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200 ring-1 ring-white/20 backdrop-blur">
          <ShieldCheck className="h-3.5 w-3.5" /> Verification
        </div>
        <VerificationPortal
          key={`${serial ?? "manual"}:${reportId ?? ""}:${code ?? ""}`}
          initialSerial={serial ?? ""}
          initialReportId={reportId ?? ""}
          initialCode={code ?? ""}
        />
      </div>
    </StaticPageHero>
  );
}
