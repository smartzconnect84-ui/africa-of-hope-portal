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
@font-face{font-family:"UnifrakturCook";font-style:normal;font-weight:700;font-display:swap;src:url("/fonts/unifrakturcook-700.woff2") format("woff2");}
@font-face{font-family:"Great Vibes";font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/great-vibes-400.woff2") format("woff2");}
.aoh-cert{position:relative;width:100%;aspect-ratio:297/210;min-height:0;overflow:hidden;background:#FFFFFF;
  container-type:inline-size;color:#12271A;box-shadow:0 18px 45px -25px rgba(15,60,35,.45);border-radius:.35cqw;
  -webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:Georgia,"Times New Roman",serif;}
.aoh-cert *{box-sizing:border-box;}
.aoh-cert-frame{position:absolute;inset:1.05cqw;border:.34cqw solid #C9A641;background:#FFFFFF;
  display:flex;flex-direction:column;padding:3.1cqw 5.6cqw 1.1cqw;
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
.aoh-cert-watermark img.aoh-cert-watermark-custom{width:62cqw;height:auto;max-height:46cqw;object-fit:contain;}
.aoh-cert-watermark span{margin-top:-3.1cqw;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:900;
  font-size:4.5cqw;line-height:1;letter-spacing:-.035em;color:#333;white-space:nowrap;transform:scaleY(1.35);}

.aoh-cert-head{display:grid;grid-template-columns:15.4cqw minmax(0,1fr) 12.4cqw;align-items:center;gap:1.2cqw;}
.aoh-cert-logo-wrap{display:flex;align-items:center;justify-content:flex-start;}
.aoh-cert-logo{height:12.6cqw;width:auto;max-width:15.4cqw;object-fit:contain;flex:none;}
.aoh-cert-logo-fallback{height:11.2cqw;width:11.2cqw;display:grid;place-items:center;border-radius:50%;
  background:#16803C;color:#D4AF37;font-weight:700;font-size:2.4cqw;letter-spacing:.1em;flex:none;}
.aoh-cert-names{min-width:0;text-align:center;padding-top:0;}
.aoh-cert-parent{margin:0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:800;color:#16803C;
  font-size:4.1cqw;line-height:1.02;letter-spacing:.005em;text-transform:uppercase;white-space:nowrap;overflow-wrap:anywhere;}
.aoh-cert-school{margin:.45cqw 0 0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;color:#16803C;
  font-size:1.24cqw;letter-spacing:.14em;text-transform:uppercase;}
.aoh-cert-address{margin:.38cqw 0 0;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;color:#0F5F2E;
  font-size:1.06cqw;letter-spacing:.01em;}
.aoh-cert-qr-wrap{display:flex;flex-direction:column;align-items:center;justify-content:center;}
.aoh-cert-qr{width:11.6cqw;height:11.6cqw;display:block;flex:none;background:#fff;padding:.12cqw;}
.aoh-cert-qr.empty{border:.12cqw dashed #C8CFCB;}
.aoh-cert-qr-caption{margin-top:.28cqw;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;
  font-size:.76cqw;line-height:1.15;color:#1C1C1C;text-align:center;word-break:break-all;}

.aoh-cert-title{margin:.9cqw 0 0;text-align:center;color:#16803C;font-family:"Helvetica Neue",Arial,sans-serif;
  font-weight:800;font-size:4.85cqw;line-height:1.04;letter-spacing:.04em;padding:0 1cqw;}
.aoh-cert-presented{margin:.5cqw 0 0;text-align:center;font-family:"Helvetica Neue",Arial,sans-serif;
  font-weight:800;font-size:.98cqw;letter-spacing:.18em;color:#0F5F2E;text-transform:uppercase;}
.aoh-cert-name{margin:.55cqw 0 0;text-align:center;color:#0A0A0A;
  font-family:"UnifrakturCook","Old English Text MT","Blackadder ITC","Times New Roman",serif;
  font-weight:700;line-height:1.08;letter-spacing:.005em;overflow-wrap:anywhere;}
.aoh-cert-line{margin:.48cqw 0 0;text-align:center;font-size:1.18cqw;color:#1C1C1C;line-height:1.4;
  font-family:Georgia,"Times New Roman",serif;padding:0 3.6cqw;}
.aoh-cert-award{margin:.9cqw 0 0;text-align:center;line-height:1.2;}
.aoh-cert-award span{display:inline-block;color:#12271A;font-weight:800;
  font-family:"Helvetica Neue",Arial,sans-serif;letter-spacing:.025em;text-transform:uppercase;
  overflow-wrap:anywhere;max-width:74cqw;border-bottom:.16cqw solid #16803C;padding:0 .6cqw .42cqw;}

.aoh-cert-meta{list-style:none;display:flex;flex-wrap:nowrap;justify-content:center;gap:8.2cqw;
  margin:1.15cqw 0 0;padding:0;}
.aoh-cert-meta li{text-align:center;min-width:0;}
.aoh-cert-meta .lbl{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;font-size:.88cqw;
  letter-spacing:.12em;color:#16803C;text-transform:uppercase;}
.aoh-cert-meta .val{display:block;margin-top:.32cqw;font-family:Georgia,"Times New Roman",serif;
  font-size:1.18cqw;color:#12271A;}

.aoh-cert-signatures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2.2cqw;
  margin-top:auto;padding:1.8cqw 2.4cqw 0;align-items:end;}
.aoh-cert-signature{text-align:center;min-width:0;display:flex;flex-direction:column;align-items:center;}
.aoh-cert-signature-stage{width:100%;height:4.5cqw;display:flex;align-items:flex-end;justify-content:center;}
.aoh-cert-signature-image{display:block;max-height:4.5cqw;max-width:17cqw;width:auto;margin:0 auto;object-fit:contain;}
.aoh-cert-signature-name{display:block;font-family:"Great Vibes",Georgia,"Times New Roman",serif;
  font-size:1.92cqw;color:#12271A;overflow-wrap:anywhere;line-height:1.1;}
.aoh-cert-signature-line{display:block;border-top:.13cqw solid #6B7A62;margin:0 auto .32cqw;width:86%;}
.aoh-cert-signature-title{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-size:1.02cqw;color:#1C1C1C;line-height:1.3;}
.aoh-cert-signature-org{display:block;font-family:"Helvetica Neue",Arial,sans-serif;font-weight:700;font-size:.88cqw;
  letter-spacing:.08em;color:#16803C;margin-top:.14cqw;text-transform:uppercase;}

.aoh-cert-foot{margin-top:.8cqw;padding-top:.55cqw;text-align:center;}
.aoh-cert-foot::before{content:"";display:block;border-top:.11cqw solid rgba(85,100,80,.55);margin-bottom:.55cqw;}
.aoh-cert-motto{margin:0 0 .65cqw;font-family:Georgia,"Times New Roman",serif;font-style:italic;
  font-size:1.18cqw;color:#16803C;line-height:1.25;}
.aoh-cert-notice{margin:0;font-family:"Helvetica Neue",Arial,sans-serif;font-size:.8cqw;line-height:1.35;color:#3F4A44;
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
