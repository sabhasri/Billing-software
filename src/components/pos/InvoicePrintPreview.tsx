"use client";

// Shown after "Complete & Print Bill": the saved invoice with paper size, copies and logo choices.
// It only reads the sale. Nothing here can create or change one.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Download, FileText, Minus, Plus, Printer, ReceiptText, Settings, X } from "lucide-react";
import InvoiceSheet, { type InvoiceExtras, type SavedReceipt } from "./InvoiceSheet";
import { downloadInvoicePdf, type PaperFormat } from "./invoicePdf";
import styles from "./InvoicePrintPreview.module.css";

interface Props extends InvoiceExtras {
  saleId: string;
  invoiceNo: string;
  onClose: () => void;
}

const MAX_COPIES = 10;
const DESIGN = { width: 1117, height: 877 };

// The default paper size is remembered on this computer, because each counter has its own printer.
const DEFAULT_PAPER_KEY = "bm_print_default_paper";
function readDefaultPaper(): PaperFormat {
  try {
    return localStorage.getItem(DEFAULT_PAPER_KEY) === "thermal" ? "thermal" : "a4";
  } catch {
    return "a4";
  }
}

export default function InvoicePrintPreview({ saleId, invoiceNo, cashierName, payments, onClose }: Props) {
  const [receipt, setReceipt] = useState<SavedReceipt | null>(null);
  const [loadError, setLoadError] = useState("");
  // The popup only exists in the browser (it opens after a sale), so storage can be read at once.
  const [defaultPaper, setDefaultPaper] = useState<PaperFormat>(readDefaultPaper);
  const [format, setFormat] = useState<PaperFormat>(defaultPaper);
  const [copies, setCopies] = useState(1);
  const [showLogo, setShowLogo] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [scale, setScale] = useState(1);
  const [thermalHeight, setThermalHeight] = useState(200);
  const dialogRef = useRef<HTMLDivElement>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const res = await fetch(`/api/receipts/${saleId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not load the invoice.");
      setReceipt(json);
    } catch (error: any) {
      setLoadError(error.message || "Could not load the invoice.");
    }
  }, [saleId]);

  useEffect(() => {
    load();
  }, [load]);

  // Smaller screens show the same design, scaled down evenly.
  useEffect(() => {
    const fit = () =>
      setScale(Math.min(1, (window.innerWidth - 16) / DESIGN.width, (window.innerHeight - 12) / DESIGN.height));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // Focus the popup itself, not a button, so a stray barcode scan cannot start printing.
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  // A thermal page is only as long as the slip.
  useEffect(() => {
    const sheet = printRef.current?.querySelector<HTMLElement>("[data-sheet]");
    if (format === "thermal" && sheet) setThermalHeight(Math.ceil((sheet.offsetHeight * 25.4) / 96) + 8);
  }, [format, receipt, showLogo]);

  const ready = receipt !== null;

  const print = useCallback(() => {
    if (ready) window.print();
  }, [ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typeof e.key !== "string") return;
      if (["F2", "F3", "F4", "F8", "F9"].includes(e.key)) e.preventDefault();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") onClose();
      if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        if (!e.repeat) print();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, print]);

  const downloadPdf = async () => {
    const sheet = printRef.current?.querySelector<HTMLElement>("[data-sheet]");
    if (!sheet || pdfBusy) return;
    setPdfBusy(true);
    setPdfError("");
    try {
      await downloadInvoicePdf(sheet, format, `${invoiceNo}${format === "thermal" ? "-80mm" : ""}.pdf`);
    } catch (error) {
      console.error("Invoice PDF failed:", error);
      setPdfError("Could not create the PDF. The sale is saved. Press Download PDF to try again.");
    } finally {
      setPdfBusy(false);
    }
  };

  const sheet = receipt ? (
    <InvoiceSheet receipt={receipt} format={format} showLogo={showLogo} cashierName={cashierName} payments={payments} />
  ) : null;

  const paperOption = (value: PaperFormat, top: number, Icon: React.ElementType, title: string, note: string) => (
    <label className={`${styles.option} ${format === value ? styles.optionOn : ""}`} style={{ top }}>
      <input type="radio" name="bm-paper" checked={format === value} onChange={() => setFormat(value)} />
      <span className={styles.dot} />
      <Icon className={styles.optionIcon} size={25} />
      <b>{title}</b>
      <small>{note}</small>
    </label>
  );

  const chooseDefault = (value: PaperFormat) => {
    setDefaultPaper(value);
    setFormat(value);
    try {
      localStorage.setItem(DEFAULT_PAPER_KEY, value);
    } catch {}
  };

  // Sits on the right of a paper size: shows which one is the default, or makes it the default.
  const defaultMark = (value: PaperFormat, top: number, title: string) =>
    defaultPaper === value ? (
      <span className={styles.isDefault} style={{ top }}>★ Default</span>
    ) : (
      <button type="button" className={styles.setDefault} style={{ top }} aria-label={`Set ${title} as default`} onClick={() => chooseDefault(value)}>
        Set default
      </button>
    );

  return (
    <>
      {createPortal(
        <div className={styles.overlay}>
          <div
            ref={dialogRef}
            tabIndex={-1}
            className={styles.modal}
            style={{ zoom: scale }}
            role="dialog"
            aria-modal="true"
            aria-label="Invoice Print Preview"
          >
            <div className={styles.headIcon}><Printer size={32} /></div>
            <h2 className={styles.title}>Invoice Print Preview</h2>
            <span className={styles.badge}>Sale completed · {invoiceNo}</span>
            <button type="button" className={styles.closeX} aria-label="Close" onClick={onClose}><X size={22} /></button>
            <div className={styles.headLine} />

            <div className={styles.preview}>
              {sheet}
              {!ready && !loadError && <p className={styles.message}>Loading the saved invoice…</p>}
              {loadError && (
                <div className={styles.message}>
                  <p>{loadError}</p>
                  <p>The sale {invoiceNo} is saved.</p>
                  <button type="button" onClick={load}>Try again</button>
                </div>
              )}
            </div>

            <div className={styles.settingsHead}><Settings size={23} />Print Settings</div>
            <div className={styles.label} style={{ top: 177 }}>Paper size</div>
            {paperOption("thermal", 206, ReceiptText, "80mm Thermal", "POS Receipt (58–80 mm)")}
            {paperOption("a4", 285, FileText, "A4", "Tax Invoice (210 × 297 mm)")}
            {defaultMark("thermal", 217, "80mm Thermal")}
            {defaultMark("a4", 296, "A4")}

            <div className={styles.label} style={{ top: 371 }}>Copies</div>
            <div className={styles.stepper}>
              <button type="button" className={styles.less} aria-label="Fewer copies" disabled={copies <= 1} onClick={() => setCopies(c => c - 1)}>
                <Minus size={16} />
              </button>
              <b aria-live="polite">{copies}</b>
              <button type="button" className={styles.more} aria-label="More copies" disabled={copies >= MAX_COPIES} onClick={() => setCopies(c => c + 1)}>
                <Plus size={16} />
              </button>
            </div>

            <label className={styles.check}>
              <input type="checkbox" checked={showLogo} onChange={e => setShowLogo(e.target.checked)} />
              <span className={styles.box}><Check size={15} strokeWidth={3.2} /></span>
              Show company logo
            </label>

            {pdfError && <p className={styles.pdfError} role="alert">{pdfError}</p>}

            <button type="button" className={styles.printButton} disabled={!ready} onClick={print}>
              <Printer size={23} />Print Invoice
            </button>
            <button type="button" className={styles.pdfButton} disabled={!ready || pdfBusy} onClick={downloadPdf}>
              <Download size={23} />{pdfBusy ? "Creating PDF…" : "Download PDF"}
            </button>
            <button type="button" className={styles.closeButton} onClick={onClose}>Close</button>
          </div>
        </div>,
        document.body
      )}

      {/* What goes to the printer: only the invoice, once per copy. Off screen until printing. */}
      {createPortal(
        <div ref={printRef} className={styles.printArea} data-bm-print aria-hidden="true">
          <style>{`
            @page { ${format === "a4" ? "size: A4; margin: 12mm;" : `size: 80mm ${thermalHeight}mm; margin: 0;`} }
            @media print {
              html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
              body > *:not([data-bm-print]) { display: none !important; }
            }
          `}</style>
          {Array.from({ length: copies }, (_, i) => (
            <div key={i} className={styles.copy}>{sheet}</div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
