// Build the public 2026/2027 prospectus PDF: public/prospectus-2026-2027.pdf
//
//   node scripts/build-prospectus.mjs
//
// The public pages link to the PDF at /prospectus-2026-2027.pdf. Edit the
// content and brand blocks below, then run this script and deploy the site.
// The internal business/marketing kit is left out on purpose; this file is the
// visitor-facing prospectus.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const root = process.cwd();
const outFile = path.join(root, "public", "prospectus-2026-2027.pdf");
const logoFile = path.join(root, "public", "logo", "aoh-logo.png");
const photoFile = path.join(root, "public", "about", "hero-community.webp");

const PAGE_W = 210;
const PAGE_H = 297;
const M = 16;
const CW = PAGE_W - M * 2;
const TOP = 25;
const BOTTOM = PAGE_H - 21;

const rgb = (hex) => {
  const v = hex.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
};
const GREEN_DARK = rgb("#022c22");
const GREEN = rgb("#065f46");
const GREEN_BRIGHT = rgb("#16803C");
const GOLD = rgb("#d9a441");
const AMBER = rgb("#b45309");
const INK = rgb("#0f172a");
const SLATE = rgb("#475569");
const MUTED = rgb("#64748b");
const LINE = rgb("#e2e8f0");
const PAPER = rgb("#f6f8f7");
const SOFT = rgb("#f7f5ee");
const WHITE = [255, 255, 255];
const CREAM = [244, 235, 214];

const CONTACT = {
  phone: "+231 776 679 963 · 0888 061 379",
  email: "afrohope033@gmail.com",
  site: "www.africaofhopelr.org",
  campus: "Boystown Junction, Lower Margibi County, Republic of Liberia",
};

const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
doc.setProperties({
  title: "AFRICA OF HOPE School of Professional Studies — 2026/2027 Prospectus",
  subject: "2026/2027 Prospectus: programmes, fees, admissions and student portal",
  author: "AFRICA OF HOPE, INC. — School of Professional Studies",
  creator: "AFRICA OF HOPE School of Professional Studies",
  keywords: "AFRICA OF HOPE, prospectus, 2026/2027, Liberia, admissions, certificate courses",
});

let y = TOP;
const imageData = { logo: null, photo: null };
const tmpDir = await mkdtemp(path.join(os.tmpdir(), "aoh-prospectus-"));

try {
  // jsPDF embeds PNG/JPEG. Convert the webp photo and normalise the logo first.
  const python = `
from PIL import Image
logo = Image.open(${JSON.stringify(logoFile)}).convert("RGBA")
logo.save(${JSON.stringify(path.join(tmpDir, "logo.png"))})
photo = Image.open(${JSON.stringify(photoFile)}).convert("RGB")
w, h = photo.size
target = 178 / 82
if w / h < target:
    nh = int(w / target)
    photo = photo.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
else:
    nw = int(h * target)
    photo = photo.crop(((w - nw) // 2, 0, (w + nw) // 2, h))
photo.save(${JSON.stringify(path.join(tmpDir, "cover.jpg"))}, quality=88)
`;
  execFileSync("python3", ["-c", python], { stdio: "inherit" });
  imageData.logo = `data:image/png;base64,${(await readFile(path.join(tmpDir, "logo.png"))).toString("base64")}`;
  imageData.photo = `data:image/jpeg;base64,${(await readFile(path.join(tmpDir, "cover.jpg"))).toString("base64")}`;
} catch (error) {
  console.warn("[prospectus] Image conversion skipped:", error.message);
}

// ── Text helpers ────────────────────────────────────────────────────────────

const setFont = (size, style = "normal", color = SLATE, family = "helvetica") => {
  doc.setFont(family, style);
  doc.setFontSize(size);
  doc.setTextColor(color[0], color[1], color[2]);
};

/** Splits Markdown-style **bold** and *italic* into styled runs. */
function inlineRuns(md) {
  const parts = String(md).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return parts.map((part) => {
    if (part.startsWith("**") && part.endsWith("**")) return { text: part.slice(2, -2), bold: true, italic: false };
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return { text: part.slice(1, -1), bold: false, italic: true };
    return { text: part, bold: false, italic: false };
  });
}

const styleOf = (run) => (run.bold ? (run.italic ? "bolditalic" : "bold") : run.italic ? "italic" : "normal");

function wordWidth(word, size) {
  let width = 0;
  for (const piece of word.pieces) {
    doc.setFont("helvetica", styleOf(piece));
    doc.setFontSize(size);
    width += doc.getTextWidth(piece.text);
  }
  return width;
}

/** Lays out rich text into lines of positioned words (x is relative to the line start). */
function layoutRich(md, width, size, firstIndent = 0) {
  const runs = inlineRuns(md);
  const words = [];
  let current = null;
  for (const run of runs) {
    for (const ch of run.text) {
      if (/\s/.test(ch)) {
        if (current) {
          words.push(current);
          current = null;
        }
        continue;
      }
      if (!current) current = { pieces: [] };
      const last = current.pieces[current.pieces.length - 1];
      if (last && last.bold === run.bold && last.italic === run.italic) last.text += ch;
      else current.pieces.push({ text: ch, bold: run.bold, italic: run.italic });
    }
  }
  if (current) words.push(current);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(size);
  const spaceW = doc.getTextWidth(" ");
  const lines = [];
  let line = [];
  let x = 0;
  let maxW = width - firstIndent;
  for (const word of words) {
    const w = wordWidth(word, size);
    const gap = line.length ? spaceW : 0;
    if (line.length && x + gap + w > maxW) {
      lines.push({ words: line, indent: lines.length === 0 ? firstIndent : 0 });
      line = [];
      x = 0;
      maxW = width;
    }
    const nextGap = line.length ? spaceW : 0;
    line.push({ ...word, x: x + nextGap });
    x += nextGap + w;
  }
  if (line.length) lines.push({ words: line, indent: lines.length === 0 ? firstIndent : 0 });
  return lines;
}

function drawRichLines(lines, { x, top, size, color = SLATE, boldColor = INK, lineH, align = "left", width = 0 }) {
  for (const line of lines) {
    if (top + lineH > BOTTOM) {
      doc.addPage();
      top = TOP;
    }
    const offset = align === "center" ? Math.max(0, (width - lineWidth(line, size)) / 2) : 0;
    for (const word of line.words) {
      let wx = x + offset + line.indent + word.x;
      for (const piece of word.pieces) {
        setFont(size, styleOf(piece), piece.bold ? boldColor : color);
        doc.text(piece.text, wx, top + size * 0.3528 * 0.92);
        wx += doc.getTextWidth(piece.text);
      }
    }
    top += lineH;
  }
  return top;
}

function lineWidth(line, size) {
  let max = 0;
  for (const word of line.words) max = Math.max(max, word.x + wordWidth(word, size));
  return max;
}

/** Draws Markdown-ish rich text at the current y and advances it. */
function rich(md, { x = M, width = CW, size = 9.7, color = SLATE, boldColor = INK, lineH = 4.9, gap = 3, align = "left", firstIndent = 0 } = {}) {
  const lines = layoutRich(md, width, size, firstIndent);
  y = drawRichLines(lines, { x, top: y, size, color, boldColor, lineH, align, width });
  y += gap;
}

function ensureSpace(height) {
  if (y + height > BOTTOM) {
    doc.addPage();
    y = TOP;
  }
}

function bullet(md, { indent = 0, size = 9.7, gap = 1.6 } = {}) {
  const lineH = 4.9;
  if (y + lineH > BOTTOM) {
    doc.addPage();
    y = TOP;
  }
  const x = M + indent;
  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.circle(x + 1.1, y + 1.55, 0.72, "F");
  const lines = layoutRich(md, CW - indent - 5.2, size);
  y = drawRichLines(lines, { x: x + 5.2, top: y, size, lineH });
  y += gap;
}

function numbered(index, md, { size = 9.7, gap = 2.2 } = {}) {
  const lineH = 4.9;
  if (y + lineH > BOTTOM) {
    doc.addPage();
    y = TOP;
  }
  doc.setFillColor(AMBER[0], AMBER[1], AMBER[2]);
  doc.circle(M + 2.1, y + 1.65, 2.1, "F");
  setFont(7.6, "bold", WHITE);
  doc.text(String(index), M + 2.1, y + 2.55, { align: "center" });
  const lines = layoutRich(md, CW - 7.5, size);
  y = drawRichLines(lines, { x: M + 7.5, top: y, size, lineH });
  y += gap;
}

function h2(number, title) {
  ensureSpace(52);
  setFont(7.8, "bold", AMBER);
  doc.text(`SECTION ${String(number).padStart(2, "0")}`, M, y + 2.6, { charSpace: 1.7 });
  setFont(18, "bold", GREEN_DARK);
  doc.text(title, M, y + 10.6);
  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.rect(M, y + 13.4, 24, 1.1, "F");
  y += 20;
}

function h3(title) {
  ensureSpace(17);
  setFont(11.2, "bold", GREEN);
  doc.text(title, M, y + 4);
  y += 8.6;
}

/** Soft callout with a gold side bar. */
function callout(title, md) {
  const size = 9.3;
  const lineH = 4.6;
  const padX = 5;
  const padY = 4.2;
  const lines = layoutRich(md, CW - padX * 2, size);
  const titleH = title ? 5.4 : 0;
  const height = padY * 2 + titleH + lines.length * lineH;
  ensureSpace(height + 2);
  doc.setFillColor(SOFT[0], SOFT[1], SOFT[2]);
  doc.roundedRect(M, y, CW, height, 2.4, 2.4, "F");
  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.roundedRect(M, y, 1.5, height, 0.7, 0.7, "F");
  let top = y + padY;
  if (title) {
    setFont(7.2, "bold", AMBER);
    doc.text(title.toUpperCase(), M + padX, top + 2.3, { charSpace: 1 });
    top += titleH;
  }
  drawRichLines(lines, { x: M + padX, top, size, color: rgb("#3f4a3f"), boldColor: INK, lineH });
  y += height + 5;
}
function table(head, rows, { widths, size = 8.5, firstColBold = false } = {}) {
  ensureSpace(34);
  autoTable(doc, {
    startY: y,
    head: [head],
    body: rows,
    theme: "grid",
    tableWidth: CW,
    margin: { left: M, right: M, top: TOP - 2, bottom: PAGE_H - BOTTOM + 3 },
    styles: {
      font: "helvetica",
      fontSize: size,
      cellPadding: { top: 2.2, right: 2.4, bottom: 2.2, left: 2.4 },
      textColor: SLATE,
      lineColor: LINE,
      lineWidth: 0.15,
      overflow: "linebreak",
      valign: "top",
    },
    headStyles: {
      fillColor: GREEN_DARK,
      textColor: WHITE,
      fontStyle: "bold",
      fontSize: size,
      lineWidth: 0,
      cellPadding: { top: 2.4, right: 2.4, bottom: 2.4, left: 2.4 },
    },
    alternateRowStyles: { fillColor: rgb("#f5f8f6") },
    columnStyles: widths
      ? Object.fromEntries(widths.map((w, i) => [i, { cellWidth: w }]))
      : firstColBold
        ? { 0: { fontStyle: "bold", textColor: INK } }
        : undefined,
  });
  y = doc.lastAutoTable.finalY + 6;
}

// ── Cover ───────────────────────────────────────────────────────────────────

{
  doc.setFillColor(GREEN_DARK[0], GREEN_DARK[1], GREEN_DARK[2]);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");

  // Decorative colour fields.
  doc.setFillColor(6, 68, 51);
  doc.circle(196, 8, 46, "F");
  doc.setFillColor(4, 55, 42);
  doc.circle(6, 292, 40, "F");

  // Logo plate.
  if (imageData.logo) {
    doc.setFillColor(WHITE[0], WHITE[1], WHITE[2]);
    doc.roundedRect(M, 15, 47, 33, 3.2, 3.2, "F");
    doc.addImage(imageData.logo, "PNG", M + 4.5, 18, 38, 27);
  } else {
    setFont(20, "bold", WHITE);
    doc.text("AFRICA OF HOPE", M, 34);
  }

  setFont(8.4, "bold", GOLD);
  doc.text("2026/2027 PROSPECTUS", PAGE_W - M, 26, { align: "right" });
  setFont(8, "normal", [173, 200, 188]);
  doc.text("School of Professional Studies", PAGE_W - M, 32.4, { align: "right" });

  setFont(35, "bold", WHITE);
  doc.text("AFRICA OF HOPE", M, 67);
  setFont(10.4, "bold", GOLD);
  doc.text("SCHOOL OF PROFESSIONAL STUDIES", M, 77, { charSpace: 1.9 });
  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.rect(M, 83, 34, 1.2, "F");

  setFont(31, "bold", WHITE);
  doc.text("Prospectus", M, 101);
  setFont(12, "italic", CREAM);
  doc.text("Certificates that open doors. Skills that build communities.", M, 111);

  // Cover photo.
  const photoTop = 120;
  const photoH = 82;
  if (imageData.photo) {
    doc.addImage(imageData.photo, "JPEG", M, photoTop, CW, photoH);
    doc.setDrawColor(GOLD[0], GOLD[1], GOLD[2]);
    doc.setLineWidth(0.5);
    doc.rect(M, photoTop, CW, photoH);
  } else {
    doc.setFillColor(6, 78, 59);
    doc.rect(M, photoTop, CW, photoH, "F");
  }

  // At a glance.
  const facts = [
    ["Academic year", "2026/2027"],
    ["Study options", "Fully online · On-site · Partially online"],
    ["Programmes", "34 short certificate and diploma courses"],
    ["Registration", "US$5 – US$45 (one-time). Tuition is sponsored."],
    ["Campus", CONTACT.campus],
    ["Online", "Available 24/7 at www.africaofhopelr.org"],
    ["Contact", `${CONTACT.phone} · ${CONTACT.email}`],
  ];
  let fy = 212;
  for (const [label, value] of facts) {
    setFont(8.3, "bold", [143, 178, 162]);
    doc.text(label.toUpperCase(), M, fy, { charSpace: 0.8 });
    setFont(9.1, "normal", WHITE);
    doc.text(value, M + 41, fy);
    doc.setDrawColor(255, 255, 255);
    doc.setGState(new doc.GState({ opacity: 0.14 }));
    doc.setLineWidth(0.15);
    doc.line(M, fy + 2.4, PAGE_W - M, fy + 2.4);
    doc.setGState(new doc.GState({ opacity: 1 }));
    fy += 7.4;
  }

  // Apply bar.
  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.roundedRect(M, 268, CW, 12.5, 3, 3, "F");
  setFont(10.6, "bold", GREEN_DARK);
  doc.text("Apply online:", M + 7, 276.2);
  doc.textWithLink("www.africaofhopelr.org/admissions", M + 38, 276.2, {
    url: "https://www.africaofhopelr.org/admissions",
  });
  doc.setDrawColor(GREEN_DARK[0], GREEN_DARK[1], GREEN_DARK[2]);
  doc.setLineWidth(0.35);
  doc.line(M + 38, 277.3, M + 38 + doc.getTextWidth("www.africaofhopelr.org/admissions"), 277.3);

  setFont(7.8, "normal", [158, 190, 176]);
  doc.text("We Heal, Educate and Empower.", PAGE_W / 2, 289, { align: "center" });
}

// ── Page 2+: Prospectus body ────────────────────────────────────────────────

doc.addPage();
y = TOP;

// 1. Who we are
h2(1, "Who we are");
rich("**AFRICA OF HOPE, INC.** is an independent, registered not-for-profit organization established in 2021. It works to transform lives, strengthen communities, and create sustainable opportunities across Liberia and beyond.");
rich("The **School of Professional Studies** is the educational arm of AFRICA OF HOPE. It offers accessible, practical, skills-based learning in business, media, technology, health and social services, hospitality and trades.");
bullet("**Motto:** “We Heal, Educate and Empower.”");
bullet("**Vision:** Empowered, healthy, educated and economically sustainable communities.");
bullet("**Mission:** Transform lives through accessible education, professional development and practical skills.");
bullet("**Reach:** Liberia and beyond.");
y += 2;
callout(
  "Please note",
  "AFRICA OF HOPE is a training school, not a university. It does not offer degree programmes. It never issues a certificate without completed coursework.",
);
y += 2;

// 2. Why students choose us
h2(2, "Why students choose us");
const reasons = [
  "**Sponsored tuition.** The training is sponsored. Learners pay only a one-time registration package, from **US$5** for two-week courses to **US$45** for six-month courses.",
  "**Three ways to study.** Learn fully online, fully on-site, or combine online lessons with one campus practical day each week.",
  "**Start your way.** Online students can enrol at any time. Choose your three training days from Monday to Saturday.",
  "**Short, job-ready courses.** Complete a two-week course, a one-month course, a three-month course or a six-month diploma.",
  "**Practice over theory.** Every module ends with a real deliverable, graded like a workplace brief.",
  "**Mentors who practise.** Instructors are working professionals.",
  "**Certificates you can verify.** Every certificate has a unique serial number that employers can check live at www.africaofhopelr.org/verify.",
  "**One student portal.** Track your lessons, calendar, assignments, quizzes, fees, receipts and certificate request in one place.",
];
reasons.forEach((item, i) => numbered(i + 1, item));
y += 2;

// 3. Study modes and schedule
h2(3, "Study modes and schedule");
table(
  ["Study mode", "How it works", "Best for"],
  [
    ["Fully online", "1 hour a day, 3 days a week. Choose any 3 days, Monday to Saturday. Enrol any time.", "Working adults and learners outside Margibi"],
    ["Fully on-site", "2 hours daily, 2 days a week at the Boystown Junction campus.", "Learners who want hands-on studio and workshop practice"],
    ["Partially online", "Online lessons plus one 2-hour campus practical day each week.", "Learners who need both flexibility and practical sessions"],
  ],
  { widths: [32, 82, 64] },
);
rich("**Intake:** Admissions for 2026/2027 are open. Classes begin in the first week of January. Online students can start as soon as they meet the requirements.");
rich("**Office hours:** 10:00 AM – 4:00 PM, Liberian time · Online support 24/7.");
y += 2;

// 4. Programmes at a glance
h2(4, "Programmes at a glance");
table(
  ["Track", "Length", "Award", "Registration", "Courses"],
  [
    ["Six-month courses", "26 weeks", "Diploma", "US$45", "7"],
    ["Three-month courses", "13 weeks", "Certificate", "US$30", "9"],
    ["One-month courses", "4 weeks", "Certificate", "US$10", "9"],
    ["Two-week courses", "2 weeks", "Certificate", "US$5", "6"],
    ["Crash courses", "1 week", "Certificate of Completion", "Free", "3"],
  ],
  { widths: [42, 24, 44, 34, 34] },
);

h3("4.1 Six-month diploma courses — US$45 registration");
[
  "**Audio Ads Production** — voice-over, scripting, jingles and radio commercials produced in a real studio workflow. Diploma in Audio Ads Production.",
  "**Media & Communication Studies** — news writing, reporting, presentation and media ethics with studio and field practice. Diploma in Media & Communication Studies.",
  "**Online-TV Production** — live streaming, camera operation, lighting, switching and publishing for online channels. Diploma in Online-TV Production.",
  "**Professional Multimedia** — graphics, video, audio and motion for work-ready multimedia producers. Diploma in Professional Multimedia.",
  "**School Administration** — school records, admissions, staff supervision, discipline systems and parent relations. Diploma in School Administration.",
  "**Secretarial Science** — office administration, shorthand speed, records, front-desk etiquette and computer applications. Diploma in Secretarial Science.",
  "**Teacher's Education** — lesson planning, classroom management and child-centred teaching with teaching practice. Diploma in Teacher Education.",
].forEach((item) => bullet(item));
y += 2.5;

h3("4.2 Three-month certificate courses — US$30 registration");
[
  "**Digital Marketing** — social campaigns, WhatsApp selling, ads, analytics and content calendars.",
  "**General Podcasting** — show formats, recording, editing and publishing.",
  "**General Public Relations** — press releases, media relations, events and reputation management.",
  "**Guidance & Counseling** — counselling skills, safeguarding, youth mentorship and referral practice.",
  "**HR Management** — recruitment, staff records, payroll basics, appraisals and workplace relations.",
  "**Monitoring & Evaluation** — indicators, data collection, field tools and donor-ready reports.",
  "**Professional Graphics** — logos, flyers, branding and print design with monthly portfolio reviews.",
  "**Project Management** — proposals, work plans, budgets, supervision and project closing.",
  "**Video Production** — shooting, directing, editing and delivery for events, adverts and online shows.",
].forEach((item) => bullet(item));
y += 2.5;

h3("4.3 One-month certificate courses — US$10 registration");
[
  "**Customer's Care & Reception** — front-desk service, phone handling, complaints and repeat-customer care.",
  "**Entrepreneurship & Business** — business ideas, costing, pricing, records and starting a small enterprise.",
  "**Introduction to Computer** — typing, files, Word, Excel, internet, email and safe device use.",
  "**Leadership & Management** — team leadership, meetings, supervision and community organisation.",
  "**Mobile Graphics** — professional flyers and adverts designed entirely on a smartphone.",
  "**Mobile Multimedia** — shoot, edit and publish video, audio and graphics from one phone.",
  "**Public Speaking** — stage confidence, speech structure, microphone technique and audience engagement.",
  "**Social Media Management** — managing business pages, content planning, growth and customer messages.",
  "**Video Podcasting** — video talk shows: set, lighting, hosting, editing and YouTube publishing.",
].forEach((item) => bullet(item));
y += 2.5;

h3("4.4 Two-week certificate courses — US$5 registration");
[
  "**Book Keeping** — daily sales records, ledgers, cash control and month-end balancing.",
  "**Event Planning** — plan, decorate, budget and coordinate weddings, programmes and launches.",
  "**Mobile Graphics (Fast Track)** — adverts and social designs on your phone in two weeks.",
  "**Project Proposal Writing** — clear NGO and business proposals with budgets and logframes.",
  "**QuickBooks** — company books, invoices, expenses and simple reports.",
  "**Speech & Article Writing** — speeches, articles and press pieces people finish reading.",
].forEach((item) => bullet(item));
y += 2.5;

h3("4.5 One-week crash courses — free");
bullet("**Financial Literacy**");
bullet("**Leadership and Management**");
bullet("**Social Media Branding for Business**");
y += 2.5;

callout(
  "Business and marketing pathway",
  "Start with *Entrepreneurship & Business* (1 month, US$10) or *Social Media Branding for Business* (1 week, free), then grow into *Digital Marketing*, *Social Media Management*, *Project Management* or *Media & Communication Studies*.",
);

// 5. Fees and payment
h2(5, "Fees and payment");
callout("Important", "**Tuition is sponsored.** The registration package is the only fixed charge.");
table(
  ["Course length", "One-time registration", "Reserve a seat with 50%"],
  [
    ["Six months", "US$45", "US$22.50"],
    ["Three months", "US$30", "US$15"],
    ["One month", "US$10", "US$5"],
    ["Two weeks", "US$5", "US$2.50"],
    ["One-week crash course", "Free", "Free"],
  ],
  { widths: [70, 58, 50] },
);
rich("**How to pay:** Use your student portal. Pay with **MTN MoMo**, **Orange Money** or **card**. Each online payment is verified with the provider, then the finance office posts it and issues your receipt. Every payment, receipt and balance is visible in your student account.");
bullet("Application, registration, tuition and examination charges are paid from the student account.");
bullet("Applicants receive their student account after an offer, so application fees are paid at registration.");
bullet("Want to help someone else learn? Choose **Support** on the website to support a learner.");
y += 2;

// 6. Admissions: four simple steps
h2(6, "Admissions: four simple steps");
[
  "**Create your account.** Apply online in minutes and choose the programme you want to study.",
  "**Upload your documents.** Add a valid ID, your school records and a passport photo in your portal.",
  "**Admissions review.** Our team reviews your application and contacts you by email, call or SMS.",
  "**Pay and start studying.** Pay your registration fee, get your student ID and attend orientation — online or on-site.",
].forEach((step, i) => numbered(i + 1, step));
y += 2;

h3("What you need");
[
  "Age 16 or older",
  "Valid ID card or passport",
  "Evidence of your education level",
  "Can read and write",
  "A smartphone",
  "Internet data",
  "A passport-size photo",
].forEach((item) => bullet(item));
y += 2.5;

h3("Key dates");
table(
  ["Item", "Detail"],
  [
    ["Academic year", "2026/2027"],
    ["Intake status", "Open — closing soon"],
    ["Classes begin", "First week of January"],
    ["Online enrolment", "Anytime, once requirements are met"],
    ["Choose your days", "Any 3 days from Monday to Saturday (fully online)"],
    ["Office hours", "10:00 AM – 4:00 PM Liberian time; online support 24/7"],
  ],
  { widths: [48, 130] },
);
rich("**Start here:** www.africaofhopelr.org/admissions");
y += 2;

// 7. What students get: the student portal
h2(7, "What students get: the student portal");
rich("Every enrolled student receives an account on the school portal. It works on a phone and on a computer.");
table(
  ["Tool", "What it does"],
  [
    ["Dashboard", "See your courses, upcoming classes and tasks in one view"],
    ["My courses", "Open lessons, materials and daily modules for your programme"],
    ["Calendar and study planner", "Plan study time around your 3 training days"],
    ["Assignments and quizzes", "Submit work and take tests online"],
    ["Study materials", "Download notes and resources from your teachers"],
    ["Messages and notifications", "Get updates from the school and your instructors"],
    ["Fees and receipts", "Pay with MTN MoMo, Orange Money or card and see every receipt"],
    ["Certificates", "Request your completion certificate and check approval status"],
    ["Helpdesk", "Ask the school for help when you need it"],
    ["AOH AI assistant", "Get quick answers about the school and your studies"],
  ],
  { widths: [58, 120] },
);
callout("Student sign-in", "Sign in at **www.africaofhopelr.org/portal**. New students can create an account from the sign-in page.");
y += 2;

// 8. Certificates you can trust
h2(8, "Certificates you can trust");
bullet("Every certificate has a **unique serial number**.");
bullet("Any employer can check a certificate live at **www.africaofhopelr.org/verify**.");
bullet("A valid result shows the holder's name, programme and issue date. A revoked certificate is clearly marked as revoked.");
bullet("Certificates are issued only after coursework is complete and checked by the school's leadership.");
bullet("Students can see their status in the portal: *Pending Approval*, *Valid* or *Revoked*.");
y += 2;
callout(
  "Our standard",
  "**Never issue a certificate without completed coursework.** This rule protects the value of every AFRICA OF HOPE certificate.",
);
y += 2;

// 9. Contact and next steps
h2(9, "Contact and next steps");
rich("**AFRICA OF HOPE, INC. — School of Professional Studies**");
bullet(`**Campus:** ${CONTACT.campus}`);
bullet(`**Online:** ${CONTACT.site}`);
bullet(`**Phone / WhatsApp:** ${CONTACT.phone}`);
bullet(`**Email:** ${CONTACT.email}`);
bullet("**Office hours:** 10:00 AM – 4:00 PM, Liberian time · Online support 24/7");
y += 5;

// Final call to action panel.
ensureSpace(52);
const ctaTop = y;
const ctaH = 46;
doc.setFillColor(GREEN_DARK[0], GREEN_DARK[1], GREEN_DARK[2]);
doc.roundedRect(M, ctaTop, CW, ctaH, 3.4, 3.4, "F");
doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
doc.rect(M, ctaTop, 1.8, ctaH, "F");
setFont(15.5, "bold", WHITE);
doc.text("Ready to start?", M + 8, ctaTop + 11.5);
setFont(9.4, "normal", CREAM);
doc.text("Apply online in minutes, or contact the admissions team:", M + 8, ctaTop + 18.5);
setFont(10.4, "bold", GOLD);
doc.textWithLink("www.africaofhopelr.org/admissions", M + 8, ctaTop + 26.5, {
  url: "https://www.africaofhopelr.org/admissions",
});
setFont(8.8, "normal", [198, 216, 206]);
doc.text(`${CONTACT.phone}  ·  ${CONTACT.email}`, M + 8, ctaTop + 33.5);
doc.text("Verify any certificate at www.africaofhopelr.org/verify", M + 8, ctaTop + 39.5);
y = ctaTop + ctaH + 6;

rich("Information is correct at the date of publication. Fees, dates and programmes follow the official website. AFRICA OF HOPE is a training school, not a university.", {
  size: 7.9,
  color: MUTED,
  lineH: 4.1,
  gap: 0,
});

// ── Header and footer on every content page ────────────────────────────────

const totalPages = doc.getNumberOfPages();
for (let page = 2; page <= totalPages; page += 1) {
  doc.setPage(page);

  doc.setFillColor(GOLD[0], GOLD[1], GOLD[2]);
  doc.rect(M, 10.2, 2.4, 2.4, "F");
  setFont(7.6, "bold", GREEN_DARK);
  const brandLabel = "AFRICA OF HOPE";
  doc.text(brandLabel, M + 4.4, 12.3, { charSpace: 0.5 });
  const brandEnd = M + 4.4 + doc.getTextWidth(brandLabel) + 0.5 * brandLabel.length + 2.4;
  setFont(7.6, "normal", MUTED);
  doc.text("·  School of Professional Studies", brandEnd, 12.3);
  setFont(7.6, "bold", AMBER);
  doc.text("2026/2027 Prospectus", PAGE_W - M, 12.3, { align: "right" });
  doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
  doc.setLineWidth(0.25);
  doc.line(M, 15.4, PAGE_W - M, 15.4);

  doc.line(M, PAGE_H - 15, PAGE_W - M, PAGE_H - 15);
  setFont(7.2, "normal", MUTED);
  doc.text("www.africaofhopelr.org  ·  +231 776 679 963  ·  afrohope033@gmail.com", M, PAGE_H - 10.2);
  doc.text(`Page ${page} of ${totalPages}`, PAGE_W - M, PAGE_H - 10.2, { align: "right" });
}

const bytes = doc.output("arraybuffer");
await writeFile(outFile, Buffer.from(bytes));
await rm(tmpDir, { recursive: true, force: true });
console.log(`[prospectus] ${path.relative(root, outFile)} (${(bytes.byteLength / 1024).toFixed(0)} kB, ${totalPages} pages)`);
