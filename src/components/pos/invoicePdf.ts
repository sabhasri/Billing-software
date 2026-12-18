// Turns the on-screen invoice into a PDF file. The libraries load only when the button is pressed.

export type PaperFormat = "a4" | "thermal";

const PX_TO_MM = 25.4 / 96;
const A4 = { width: 210, height: 297, margin: 12 };

/**
 * Where an A4 page may end, in CSS pixels from the top of the sheet: after a product row or
 * before a closing block, so a line is never cut in half.
 */
function breakPoints(sheet: HTMLElement): number[] {
  const top = sheet.getBoundingClientRect().top;
  const rows = Array.from(sheet.querySelectorAll("tbody tr"), el => el.getBoundingClientRect().bottom - top);
  const blocks = Array.from(sheet.querySelectorAll("[data-keep]"), el => el.getBoundingClientRect().top - top);
  return [...rows, ...blocks].sort((a, b) => a - b);
}

export async function downloadInvoicePdf(sheet: HTMLElement, format: PaperFormat, fileName: string): Promise<void> {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);

  const width = sheet.offsetWidth;
  const height = sheet.offsetHeight;
  if (!width || !height) throw new Error("The invoice is not ready yet.");
  const canvas = await toCanvas(sheet, { pixelRatio: 2, backgroundColor: "#ffffff", skipFonts: true });

  if (format === "thermal") {
    const pageHeight = Math.ceil(height * PX_TO_MM) + 4;
    const pdf = new jsPDF({ unit: "mm", format: [80, pageHeight], orientation: pageHeight >= 80 ? "portrait" : "landscape" });
    const imageWidth = 76;
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 2, 2, imageWidth, (height * imageWidth) / width);
    pdf.save(fileName);
    return;
  }

  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const imageWidth = A4.width - A4.margin * 2;
  const mmPerPx = imageWidth / width;
  const pageHeightPx = (A4.height - A4.margin * 2) / mmPerPx;
  const stops = breakPoints(sheet);
  const scale = canvas.width / width;

  let start = 0;
  let first = true;
  while (start < height - 1) {
    let end = height;
    if (end - start > pageHeightPx) {
      const limit = start + pageHeightPx;
      end = [...stops].reverse().find(y => y > start && y <= limit) ?? limit;
    }
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = Math.max(1, Math.round((end - start) * scale));
    const context = slice.getContext("2d");
    if (!context) throw new Error("This browser cannot create the PDF.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, slice.width, slice.height);
    context.drawImage(canvas, 0, -Math.round(start * scale));

    if (!first) pdf.addPage();
    pdf.addImage(slice.toDataURL("image/jpeg", 0.95), "JPEG", A4.margin, A4.margin, imageWidth, (end - start) * mmPerPx);
    first = false;
    start = end;
  }
  pdf.save(fileName);
}
