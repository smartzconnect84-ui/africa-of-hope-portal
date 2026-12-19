import jsPDF from "jspdf";

export interface PaymentReceiptPdfData {
  receiptNumber: string;
  studentName: string;
  studentEmail?: string;
  category: string;
  amountLabel: string;
  method: string;
  paidOn: string;
  transactionReference?: string;
  ledgerAmountLabel?: string;
  schoolName: string;
  schoolContact?: string;
}

/** Downloads one confirmed payment receipt as a printable PDF. */
export function downloadPaymentReceiptPdf(data: PaymentReceiptPdfData): void {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let y = 20;

  doc.setFillColor(22, 128, 60);
  doc.rect(0, 0, pageWidth, 32, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(data.schoolName.toUpperCase().slice(0, 68), margin, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Official payment receipt", margin, 21);
  if (data.schoolContact) doc.text(data.schoolContact.slice(0, 90), margin, 27);

  y = 44;
  doc.setTextColor(18, 22, 19);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("PAYMENT RECEIPT", margin, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(90, 100, 95);
  doc.text(`Receipt no. ${data.receiptNumber || "-"}`, margin, y + 7);
  doc.text(`Date paid: ${data.paidOn || "-"}`, margin, y + 12);

  y += 24;
  doc.setDrawColor(220, 226, 222);
  doc.line(margin, y, pageWidth - margin, y);
  y += 9;

  const rows: Array<[string, string]> = [
    ["Received from", data.studentName || "-"],
    ...(data.studentEmail ? [["Email", data.studentEmail] as [string, string]] : []),
    ["Payment for", data.category || "-"],
    ["Method", data.method || "-"],
    ["Transaction reference", data.transactionReference || "-"],
  ];
  if (data.ledgerAmountLabel) rows.push(["Credited to fee account", data.ledgerAmountLabel]);

  doc.setFontSize(10);
  for (const [label, value] of rows) {
    const valueLines = doc.splitTextToSize(value || "-", contentWidth - 58);
    doc.setTextColor(100, 110, 105);
    doc.setFont("helvetica", "normal");
    doc.text(label, margin, y);
    doc.setTextColor(18, 22, 19);
    doc.setFont("helvetica", "bold");
    doc.text(valueLines, margin + 58, y);
    y += Math.max(8, valueLines.length * 5 + 3);
    doc.setDrawColor(235, 239, 237);
    doc.line(margin, y - 4, pageWidth - margin, y - 4);
  }

  y += 4;
  doc.setFillColor(238, 247, 241);
  doc.roundedRect(margin, y, contentWidth, 20, 3, 3, "F");
  doc.setTextColor(100, 110, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("AMOUNT PAID", margin + 6, y + 8);
  doc.setTextColor(22, 128, 60);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(data.amountLabel || "-", margin + 6, y + 16);

  const footerY = doc.internal.pageSize.getHeight() - 26;
  doc.setTextColor(120, 130, 125);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(
    "This receipt confirms the payment above was recorded by the school finance office.",
    margin,
    footerY,
  );
  doc.text("System generated. No signature required.", margin, footerY + 5);

  const safeNumber = (data.receiptNumber || "payment").replace(/[^a-z0-9-]/gi, "-").slice(0, 48);
  doc.save(`receipt-${safeNumber || "AOH"}.pdf`);
}
