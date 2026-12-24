import { existsSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { CertificateSnapshot } from "@/server/db/schema";
import { env } from "@/server/env";

// Türkçe harfler için gömülü yazı tipleri (PDF'in yerleşik tiplerinde ğ, ş, ı yoktur).
const font = (pkg: string, file: string) => path.join(process.cwd(), "node_modules/@expo-google-fonts", pkg, file);
const FONTS = {
  display: font("space-grotesk", "700Bold/SpaceGrotesk_700Bold.ttf"),
  body: font("inter", "400Regular/Inter_400Regular.ttf"),
  strong: font("inter", "600SemiBold/Inter_600SemiBold.ttf"),
};
const NAVY = "#0B0D16",
  MUTED = "#52617A",
  TEAL = "#4C6A00";

function start(options: PDFKit.PDFDocumentOptions) {
  const doc = new PDFDocument(options),
    chunks: Buffer[] = [];
  for (const [name, file] of Object.entries(FONTS)) doc.registerFont(name, file);
  const done = new Promise<Buffer>((ok, no) =>
    doc
      .on("data", (c: Buffer) => chunks.push(c))
      .on("end", () => ok(Buffer.concat(chunks)))
      .on("error", no),
  );
  return { doc, done };
}
/** Marka işareti: piksel dağ ve bayrak. */
function mark(doc: PDFKit.PDFDocument, x: number, y: number, u: number) {
  const cell = (cx: number, cy: number, w = 1) => doc.rect(x + cx * u, y + cy * u, w * u + 0.2, u + 0.2).fill();
  doc.fillColor(NAVY);
  [
    [3, 2, 1],
    [2, 3, 3],
    [1, 4, 5],
    [0, 5, 7],
    [0, 6, 7],
  ].forEach(([a, b, w]) => cell(a!, b!, w));
  doc.fillColor("#B5E61D");
  cell(3, 0, 3);
  cell(3, 1);
}
export async function certificatePdf(number: string, s: CertificateSnapshot, issuedAt: Date) {
  const { doc, done } = start({
      size: "A4",
      layout: "landscape",
      margin: 0,
      info: { Title: `${s.title} - ${s.name}`, Author: "BAÜN Game Jam" },
    }),
    H = 595.28;
  // Alt kenarda belge numarasından üretilen piksel arazi.
  let h = 5,
    seed = [...number].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  for (let x = 0; x < 106; x++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    h = Math.max(2, Math.min(9, h + ((seed >>> 16) % 3) - 1));
    doc.rect(x * 8, H - h * 8, 8.2, h * 8).fill("#EEF7D6");
    if ((seed >>> 8) % 11 === 0) doc.rect(x * 8, H - Math.max(1, h - 2) * 8, 8, 8).fill("#B5E61D");
  }
  const seal = path.join(process.cwd(), "public/baun-logo.png");
  if (existsSync(seal)) doc.image(seal, 56, 46, { width: 46 });
  else mark(doc, 60, 52, 5);
  doc
    .font("strong")
    .fontSize(13)
    .fillColor(NAVY)
    .text("BAÜN Game Jam", 114, 54)
    .font("body")
    .fontSize(10)
    .fillColor(MUTED)
    .text("Balıkesir Üniversitesi", 114, 71);
  doc.font("display").fontSize(38).fillColor(NAVY).text(s.title, 60, 150, { width: 720 });
  doc.font("body").fontSize(12).fillColor(MUTED).text("Sayın", 60, 214);
  doc.font("display").fontSize(30).fillColor(TEAL).text(s.name, 60, 232, { width: 720 });
  doc.font("body").fontSize(14).fillColor(NAVY).text(s.text, 60, 286, { width: 560, lineGap: 5 });
  if (s.signer)
    doc
      .font("strong")
      .fontSize(12)
      .fillColor(NAVY)
      .text(s.signer, 60, 410, { width: 300 })
      .font("body")
      .fontSize(10)
      .fillColor(MUTED)
      .text(s.signerTitle, 60, 427, { width: 300 });
  const url = `${env().APP_URL}/belge/${number}`;
  doc.image(await QRCode.toBuffer(url, { margin: 0, width: 300 }), 690, 360, { width: 92 });
  doc
    .font("body")
    .fontSize(8.5)
    .fillColor(MUTED)
    .text(`Belge no: ${number}`, 560, 460, { width: 222, align: "right" })
    .text(`Veriliş: ${new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul" }).format(issuedAt)}`, 560, 473, {
      width: 222,
      align: "right",
    });
  doc.end();
  return done;
}
/** Tablolu rapor; satırlar sayfaya sığmazsa başlık yeni sayfada yinelenir. */
export async function tablePdf(title: string, subtitle: string, columns: string[], rows: (string | number | null)[][]) {
  const wide = columns.length > 5,
    { doc, done } = start({
      size: "A4",
      layout: wide ? "landscape" : "portrait",
      margin: 40,
      bufferPages: true,
      info: { Title: title },
    });
  const width = doc.page.width - 80,
    bottom = doc.page.height - 56,
    size = columns.length > 9 ? 7 : 8.5;
  const weight = columns.map((c, i) =>
      Math.max(c.length, ...rows.slice(0, 200).map((r) => Math.min(34, String(r[i] ?? "").length)), 4),
    ),
    total = weight.reduce((a, b) => a + b, 0),
    widths = weight.map((w) => (w / total) * width);
  mark(doc, 40, 40, 3.2);
  doc
    .font("display")
    .fontSize(17)
    .fillColor(NAVY)
    .text(title, 72, 38)
    .font("body")
    .fontSize(9)
    .fillColor(MUTED)
    .text(subtitle, 72, 60);
  let y = 88;
  const line = (cells: string[], head = false) => {
    doc.font(head ? "strong" : "body").fontSize(size);
    const h = Math.max(...cells.map((c, i) => doc.heightOfString(c || " ", { width: widths[i]! - 8 }))) + 8;
    if (y + h > bottom) {
      doc.addPage();
      y = 40;
      if (!head) line(columns, true);
      doc.font("body").fontSize(size);
    }
    if (head) doc.rect(40, y, width, h).fill("#F1F5F9");
    let x = 40;
    for (const [i, c] of cells.entries()) {
      doc.fillColor(NAVY).text(c, x + 4, y + 4, { width: widths[i]! - 8 });
      x += widths[i]!;
    }
    doc
      .moveTo(40, y + h)
      .lineTo(40 + width, y + h)
      .lineWidth(0.5)
      .stroke("#DCE3EC");
    y += h;
  };
  line(columns, true);
  for (const r of rows)
    line(r.map((c) => (typeof c === "number" ? c.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : (c ?? ""))));
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc
      .font("body")
      .fontSize(8)
      .fillColor(MUTED)
      .text(`${i + 1} / ${range.count}`, 40, doc.page.height - 50, { width, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
