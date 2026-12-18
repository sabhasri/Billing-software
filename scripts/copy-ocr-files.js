// Copies the label-reading (OCR) files out of node_modules into public/tesseract/, so the phone loads
// them from BillMaster itself and never from the internet. Run again after updating tesseract.js:
//
//   npm run ocr-files
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const nm = path.join(root, "node_modules");
const out = path.join(root, "public", "tesseract");

const files = [
  // the worker
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  // the reader itself (LSTM engine; the phone picks the fastest build it can run)
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "core/tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "core/tesseract-core-simd-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "core/tesseract-core-relaxedsimd-lstm.wasm.js"],
  // English language data (the labels we read are English: MRP, Rs, Net Qty ...)
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz"],
];

for (const [from, to] of files) {
  const source = path.join(nm, from);
  if (!fs.existsSync(source)) {
    console.error(`Missing ${from}. Run npm install first.`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(path.join(out, to)), { recursive: true });
  fs.copyFileSync(source, path.join(out, to));
  console.log(`${to}  ${(fs.statSync(path.join(out, to)).size / 1048576).toFixed(1)} MB`);
}
