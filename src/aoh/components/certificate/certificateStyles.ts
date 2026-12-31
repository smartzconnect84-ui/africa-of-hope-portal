/**
 * Print-accurate styling for the official A4 landscape completion certificate.
 * Matches the approved sample: green corner wedges with the logo, header logo +
 * institution name + address + QR at top right, blackletter holder name, green
 * award underline, three-column completion/award/duration row, centered logo
 * watermark, three signatories and the motto/footer notice at the bottom.
 *
 * Sizes use `cqw` (1% of the certificate width), so preview, print and PDF match.
 */
export const CERTIFICATE_PRINT_CSS = `
@import url("https://fonts.googleapis.com/css2?family=UnifrakturCook:wght@700&family=Great+Vibes&display=swap");
.aoh-cert{position:relative;width:100%;aspect-ratio:297/210;min-height:0;overflow:hidden;background:#FFFFFF;
  container-type:inline-size;color:#12271A;box-shadow:0 18px 45px -25px rgba(15,60,35,.45);border-radius:.35cqw;
  -webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:Georgia,"Times New Roman",serif;}
.aoh-cert *{box-sizing:border-box;}
.aoh-cert-frame{position:absolute;inset:1.05cqw;border:.34cqw solid #C9A641;background:#FFFFFF;
  display:flex;flex-direction:column;padding:1.5cqw 6.2cqw 1cqw;
  box-shadow:inset 0 0 0 .12cqw #ffffff, inset 0 0 0 .22cqw #16803C;}
.aoh-cert-frame > *{position:relative;z-index:2;}
.aoh-cert-frame > .aoh-cert-watermark{z-index:1;}
.aoh-cert-inner{position:absolute !important;inset:.72cqw;border:.1cqw solid rgba(22,128,60,.5);pointer-events:none;z-index:3 !important;}

/* Green corner wedges with a small institutional logo, as on the sample. */
.aoh-cert-corner{position:absolute;width:11.5cqw;height:10.5cqw;pointer-events:none;z-index:4;}
.aoh-cert-corner.tl{top:0;left:0;}
.aoh-cert-corner.br{right:0;bottom:0;transform:rotate(180deg);}
.aoh-cert-corner svg{position:absolute;inset:0;width:100%;height:100%;}
.aoh-cert-corner img{position:absolute;top:.65cqw;left:.95cqw;width:4.1cqw;height:4.1cqw;object-fit:contain;}

/* Faint institutional logo watermark behind the body text. */
.aoh-cert-watermark{position:absolute !important;left:50%;top:50%;transform:translate(-50%,-50%);width:58cqw;
  display:flex;flex-direction:column;align-items:center;pointer-events:none;opacity:.13;filter:grayscale(1);}
.aoh-cert-watermark img{width:39cqw;height:auto;max-height:34cqw;object-fit:contain;}
.aoh-cert-watermark span{margin-top:-3.1cqw;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:900;
  font-size:4.5cqw;line-height:1;letter-spacing:-.035em;color:#333;white-space:nowrap;transform:scaleY(1.35);}

.aoh-cert-head{display:grid;grid-template-columns:13.2cqw minmax(0,1fr) 12.4cqw;align-items:start;gap:1.2cqw;}
.aoh-cert-logo-wrap{display:flex;align-items:flex-start;justify-content:flex-start;}
.aoh-cert-logo{height:10.4cqw;width:auto;max-width:12.4cqw;object-fit:contain;flex:none;}
.aoh-cert-logo-fallback{height:9.4cqw;width:9.4cqw;display:grid;place-items:center;border-radius:50%;
  background:#16803C;color:#D4AF37;font-weight:700;font-size:2cqw;letter-spacing:.1em;flex:none;}
.aoh-cert-names{min-width:0;text-align:center;padding-top:.35cqw;}
.aoh-cert-parent{margin:0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:800;color:#16803C;
  font-size:3.55cqw;line-height:1.02;letter-spacing:.005em;text-transform:uppercase;white-space:nowrap;}
.aoh-cert-school{margin:.45cqw 0 0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;color:#16803C;
  font-size:1.04cqw;letter-spacing:.15em;text-transform:uppercase;}
.aoh-cert-address{margin:.38cqw 0 0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;color:#0F5F2E;
  font-size:.9cqw;letter-spacing:.01em;}
.aoh-cert-qr-wrap{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;}
.aoh-cert-qr{width:10.9cqw;height:10.9cqw;display:block;flex:none;background:#fff;padding:.12cqw;}
.aoh-cert-qr.empty{border:.12cqw dashed #C8CFCB;}
.aoh-cert-qr-caption{margin-top:.28cqw;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;
  font-size:.64cqw;line-height:1.15;color:#1C1C1C;text-align:center;word-break:break-all;}

.aoh-cert-title{margin:1.15cqw 0 0;text-align:center;color:#16803C;font-family:"Helvetica Neue",Arial,sans-serif;
  font-weight:800;font-size:4.35cqw;line-height:1.04;letter-spacing:.045em;padding:0 1cqw;}
.aoh-cert-presented{margin:.55cqw 0 0;text-align:center;font-family:"Helvetica Neue",Arial,sans-serif;
  font-weight:800;font-size:.88cqw;letter-spacing:.2em;color:#0F5F2E;text-transform:uppercase;}
.aoh-cert-name{margin:.65cqw 0 0;text-align:center;color:#0A0A0A;
  font-family:"UnifrakturCook","Old English Text MT","Blackadder ITC","Times New Roman",serif;
  font-weight:700;line-height:1.08;letter-spacing:.005em;overflow-wrap:anywhere;}
.aoh-cert-line{margin:.55cqw 0 0;text-align:center;font-size:1.04cqw;color:#1C1C1C;line-height:1.42;
  font-family:Georgia,"Times New Roman",serif;padding:0 4.2cqw;}
.aoh-cert-award{margin:1.05cqw 0 0;text-align:center;line-height:1.2;}
.aoh-cert-award span{display:inline-block;color:#12271A;font-weight:800;
  font-family:"Helvetica Neue",Arial,sans-serif;letter-spacing:.025em;text-transform:uppercase;
  overflow-wrap:anywhere;max-width:76cqw;border-bottom:.16cqw solid #16803C;padding:0 .6cqw .42cqw;}

.aoh-cert-meta{list-style:none;display:flex;flex-wrap:nowrap;justify-content:center;gap:8.5cqw;
  margin:1.5cqw 0 0;padding:0;}
.aoh-cert-meta li{text-align:center;min-width:0;}
.aoh-cert-meta .lbl{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;font-size:.76cqw;
  letter-spacing:.13em;color:#16803C;text-transform:uppercase;}
.aoh-cert-meta .val{display:block;margin-top:.32cqw;font-family:Georgia,"Times New Roman",serif;
  font-size:1.02cqw;color:#12271A;}

.aoh-cert-signatures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2.2cqw;
  margin-top:auto;padding:2.4cqw 2.4cqw 0;align-items:end;}
.aoh-cert-signature{text-align:center;min-width:0;display:flex;flex-direction:column;align-items:center;}
.aoh-cert-signature-image{display:block;height:4.3cqw;max-width:16cqw;margin:0 auto -.35cqw;object-fit:contain;}
.aoh-cert-signature-space{display:block;height:4.3cqw;}
.aoh-cert-signature-name{display:block;font-family:"Great Vibes",Georgia,"Times New Roman",serif;
  font-size:1.62cqw;color:#12271A;overflow-wrap:anywhere;line-height:1.1;}
.aoh-cert-signature-line{display:block;border-top:.13cqw solid #6B7A62;margin:.22cqw auto .32cqw;width:86%;}
.aoh-cert-signature-title{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-size:.88cqw;color:#1C1C1C;line-height:1.3;}
.aoh-cert-signature-org{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;font-size:.77cqw;
  letter-spacing:.09em;color:#16803C;margin-top:.14cqw;text-transform:uppercase;}

.aoh-cert-foot{margin-top:1.1cqw;padding-top:.65cqw;text-align:center;}
.aoh-cert-foot::before{content:"";display:block;border-top:.11cqw solid rgba(85,100,80,.55);margin-bottom:.65cqw;}
.aoh-cert-motto{margin:0 0 .75cqw;font-family:Georgia,"Times New Roman",serif;font-style:italic;
  font-size:1.02cqw;color:#16803C;line-height:1.25;}
.aoh-cert-notice{margin:0;font-family:"Helvetica Neue",Arial,sans-serif;font-size:.68cqw;line-height:1.35;color:#3F4A44;
  overflow-wrap:anywhere;}

.aoh-cert-revoked{position:absolute !important;inset:0;display:grid;place-items:center;pointer-events:none;z-index:5 !important;}
.aoh-cert-revoked span{transform:rotate(-18deg);font-family:"Helvetica Neue",Arial,sans-serif;font-weight:800;
  font-size:10cqw;letter-spacing:.24em;color:rgba(169,68,66,.14);border:.6cqw solid rgba(169,68,66,.14);
  padding:.4cqw 2cqw;border-radius:.6cqw;}

@media print{
  .aoh-cert{box-shadow:none !important;border-radius:0 !important;width:297mm;height:210mm;min-height:0;aspect-ratio:auto;}
  .aoh-cert *{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
}
`;
