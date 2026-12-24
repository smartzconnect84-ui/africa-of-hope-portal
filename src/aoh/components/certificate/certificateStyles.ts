/**
 * Print-accurate styling for the A4 landscape certificate.
 *
 * Sizes are expressed in `cqw` (1% of the certificate's own width), so the same
 * markup is pixel-identical in the portal preview, the print sheet and the
 * downloaded PDF layout. Only the container's width changes.
 */
export const CERTIFICATE_PRINT_CSS = `
.aoh-cert{position:relative;width:100%;aspect-ratio:297/210;min-height:0;overflow:hidden;background:#FFFFFF;
  container-type:inline-size;color:#1C1C1C;box-shadow:0 18px 45px -25px rgba(15,60,35,.45);border-radius:.4cqw;
  -webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:Georgia,"Times New Roman",serif;}
.aoh-cert *{box-sizing:border-box;}
.aoh-cert-frame{position:absolute;inset:2.2cqw;border:.5cqw solid #D4AF37;background:#FFFFFF;
  display:flex;flex-direction:column;padding:2.4cqw 3.2cqw 1.3cqw;}
.aoh-cert-inner{position:absolute;inset:.9cqw;border:.14cqw solid rgba(22,128,60,.45);pointer-events:none;}
.aoh-cert-corner{position:absolute;width:16cqw;height:16cqw;pointer-events:none;}
.aoh-cert-corner.tl{top:0;left:0;}
.aoh-cert-corner.br{right:0;bottom:0;}
.aoh-cert-watermark{position:absolute;right:12cqw;top:16cqw;width:26cqw;height:30cqw;pointer-events:none;}

.aoh-cert-head{display:flex;align-items:flex-start;justify-content:space-between;gap:1.4cqw;}
.aoh-cert-lockup{display:flex;align-items:center;gap:1.6cqw;min-width:0;padding-left:2.2cqw;}
.aoh-cert-logo{height:9.4cqw;width:auto;max-width:12cqw;object-fit:contain;flex:none;}
.aoh-cert-logo-fallback{height:9.4cqw;width:9.4cqw;display:grid;place-items:center;border-radius:50%;
  background:#16803C;color:#D4AF37;font-weight:700;font-size:2cqw;letter-spacing:.1em;flex:none;}
.aoh-cert-names{min-width:0;}
.aoh-cert-parent{margin:0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:800;color:#16803C;
  font-size:3.1cqw;line-height:1.02;letter-spacing:.01em;text-transform:uppercase;}
.aoh-cert-school{margin:.3cqw 0 0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;color:#16803C;
  font-size:1.3cqw;letter-spacing:.17em;text-transform:uppercase;}
.aoh-cert-motto{margin:.45cqw 0 0;font-family:Georgia,"Times New Roman",serif;font-style:italic;font-weight:400;color:#0F5F2E;
  font-size:1.18cqw;letter-spacing:.02em;}
.aoh-cert-title{margin:1.9cqw 0 0;text-align:center;color:#0F5F2E;font-family:"Helvetica Neue",Arial,sans-serif;
  font-weight:800;font-size:4.5cqw;line-height:1.06;letter-spacing:.05em;padding:0 1cqw;}
.aoh-cert-presented{display:flex;align-items:center;justify-content:center;gap:1.2cqw;margin:1.3cqw 0 0;
  font-family:"Helvetica Neue",Arial,sans-serif;font-weight:600;font-size:1.16cqw;letter-spacing:.3em;color:#5B6660;}
.aoh-cert-hairline{width:5.5cqw;height:.14cqw;background:#D4AF37;display:inline-block;}
.aoh-cert-name{margin:.6cqw 0 0;text-align:center;color:#12271A;font-family:Georgia,"Times New Roman",serif;
  font-style:italic;font-weight:400;line-height:1.24;letter-spacing:.01em;overflow-wrap:anywhere;}
.aoh-cert-line{margin:.65cqw 0 0;text-align:center;font-size:1.12cqw;color:#3F4A44;line-height:1.5;
  font-family:Georgia,"Times New Roman",serif;padding:0 2.4cqw;}
.aoh-cert-award{margin:.65cqw 0 0;text-align:center;color:#16803C;font-weight:700;line-height:1.2;
  font-family:"Helvetica Neue",Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;
  overflow-wrap:anywhere;padding:0 1.6cqw;}

.aoh-cert-meta{list-style:none;display:flex;flex-wrap:wrap;justify-content:center;gap:.5cqw 2.8cqw;
  margin:1.5cqw 0 0;padding:0;}
.aoh-cert-meta li{text-align:center;min-width:8.4cqw;}
.aoh-cert-meta .lbl{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;font-size:.8cqw;
  letter-spacing:.16em;color:#A9822A;text-transform:uppercase;}
.aoh-cert-meta .val{display:block;margin-top:.2cqw;font-size:1.08cqw;color:#1C1C1C;border-bottom:.12cqw solid #E7D9AD;
  padding-bottom:.16cqw;}
.aoh-cert-meta .val.mono{font-family:"Courier New",monospace;font-size:1cqw;letter-spacing:.02em;}

.aoh-cert-signatures{display:flex;justify-content:space-between;gap:1.6cqw;margin-top:auto;padding:1.4cqw 2.2cqw 0;}
.aoh-cert-signature{flex:1 1 0;text-align:center;min-width:0;}
.aoh-cert-signature-image{display:block;height:4.6cqw;margin:0 auto -.2cqw;object-fit:contain;}
.aoh-cert-signature-space{display:block;height:4.6cqw;}
.aoh-cert-signature-name{display:block;font-family:Georgia,serif;font-style:italic;font-size:1.25cqw;color:#12271A;
  overflow-wrap:anywhere;line-height:1.2;}
.aoh-cert-signature-line{display:block;border-top:.14cqw solid #9AA5A0;margin:.24cqw auto .22cqw;width:86%;}
.aoh-cert-signature-title{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-size:.98cqw;color:#1C1C1C;
  line-height:1.3;}
.aoh-cert-signature-org{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;font-size:.86cqw;
  letter-spacing:.12em;color:#16803C;margin-top:.1cqw;text-transform:uppercase;}

.aoh-cert-foot{display:flex;align-items:center;gap:1.4cqw;margin-top:1.1cqw;padding-top:.6cqw;
  border-top:.12cqw solid rgba(212,175,55,.55);}
.aoh-cert-qr-spacer,.aoh-cert-qr-wrap{width:6.2cqw;flex:none;}
.aoh-cert-qr-wrap{display:flex;justify-content:flex-end;}
.aoh-cert-foot-text{flex:1 1 auto;min-width:0;text-align:center;}
.aoh-cert-notice{margin:0;font-family:"Helvetica Neue",Arial,sans-serif;font-size:.74cqw;line-height:1.4;color:#4B5563;
  overflow-wrap:anywhere;}
.aoh-cert-address{margin:.24cqw 0 0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;font-size:.74cqw;
  letter-spacing:.08em;color:#0F5F2E;text-transform:uppercase;}
.aoh-cert-qr{width:6.2cqw;height:6.2cqw;display:block;flex:none;background:#fff;}
.aoh-cert-qr.empty{border:.12cqw dashed #C8CFCB;}

.aoh-cert-revoked{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;}
.aoh-cert-revoked span{transform:rotate(-18deg);font-family:"Helvetica Neue",Arial,sans-serif;font-weight:800;
  font-size:10cqw;letter-spacing:.24em;color:rgba(169,68,66,.12);border:.6cqw solid rgba(169,68,66,.12);
  padding:.4cqw 2cqw;border-radius:.6cqw;}

@media print{
  .aoh-cert{box-shadow:none;border-radius:0;width:297mm;height:210mm;min-height:0;aspect-ratio:auto;}
}
`;

/** Wraps the certificate markup so the browser prints one A4 landscape page. */
export function certificateDocument(markup: string, title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>@page{size:A4 landscape;margin:0}html,body{margin:0;padding:0;background:#fff}
.aoh-cert{width:297mm;height:210mm;min-height:210mm;box-shadow:none !important;border-radius:0 !important}
${CERTIFICATE_PRINT_CSS}</style></head><body>${markup}</body></html>`;
}
