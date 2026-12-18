"use client";

// The invoice itself. The same component is used on screen, on paper and in the PDF.

import React from "react";
import { CreditCard, MapPin, Phone } from "lucide-react";
import styles from "./InvoicePrintPreview.module.css";

/** As returned by GET /api/receipts/[id]: the sale exactly as it was saved. */
export interface SavedReceipt {
  invoiceNumber: string;
  date: string;
  store: { name: string; address: string; phone: string; gstNumber: string | null; currency: string };
  customer: { name: string; phone: string };
  paymentMode: string;
  subtotal: number;
  discountAmount: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  grandTotal: number;
  items: {
    id: string;
    productName: string;
    sku: string;
    quantity: number;
    sellingPrice: number;
    discountPercent: number;
    total: number;
    gstRate: number;
  }[];
}

export interface InvoiceExtras {
  cashierName: string;
  /** Split payment lines, as saved with the sale. */
  payments?: { mode: string; amount: number }[];
}

// The line under the company name, the same one the POS receipt has always printed.
const BUSINESS_LINE = "Retail & Electronics";

export function money(amount: number, currency = "INR") {
  const symbol = currency.includes("INR") ? "₹" : `${currency} `;
  const sign = amount < 0 ? "- " : "";
  return sign + symbol + Math.abs(amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(value: string) {
  const date = new Date(value);
  const day = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const time = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}`;
}

/** One sale line can be saved as several stock batches; the customer sees it once. */
function mergeLines(items: SavedReceipt["items"]) {
  const lines = new Map<string, SavedReceipt["items"][number]>();
  for (const item of items) {
    const key = `${item.sku}|${item.sku ? "" : item.productName}|${item.sellingPrice}|${item.discountPercent}`;
    const line = lines.get(key);
    if (line) {
      line.quantity += item.quantity;
      line.total += item.total;
    } else {
      lines.set(key, { ...item });
    }
  }
  return [...lines.values()];
}

function summaryRows(receipt: SavedReceipt) {
  const rates = new Set(receipt.items.map(i => i.gstRate));
  // The rate is named only when every product on the bill has the same one.
  const half = rates.size === 1 && receipt.cgst > 0 ? ` (${receipt.items[0].gstRate / 2}%)` : "";
  const currency = receipt.store.currency;
  const rows: [string, string][] = [["Subtotal", money(receipt.subtotal, currency)]];
  if (receipt.discountAmount > 0) rows.push(["Discount", money(-receipt.discountAmount, currency)]);
  rows.push([`CGST${half}`, money(receipt.cgst, currency)]);
  rows.push([`SGST${half}`, money(receipt.sgst, currency)]);
  if (receipt.roundOff) rows.push(["Round off", money(receipt.roundOff, currency)]);
  return rows;
}

interface SheetProps extends InvoiceExtras {
  receipt: SavedReceipt;
  format: "a4" | "thermal";
  showLogo: boolean;
}

export default function InvoiceSheet({ receipt, format, showLogo, cashierName, payments }: SheetProps) {
  const { store, customer } = receipt;
  const currency = store.currency;
  const lines = mergeLines(receipt.items);
  const rows = summaryRows(receipt);
  const isCredit = receipt.paymentMode === "Credit";
  const splitLines = payments && payments.length > 1 ? payments : [];
  const mark = showLogo ? <div className={styles.mark}>{store.name.charAt(0).toUpperCase()}</div> : null;

  if (format === "thermal") {
    return (
      <article className={styles.slip} data-sheet>
        <div className={styles.center}>
          {mark}
          <h2>{store.name}</h2>
          <div>{BUSINESS_LINE}</div>
          <div>{store.address}</div>
          <div>{store.phone}</div>
          {store.gstNumber && <b>GSTIN: {store.gstNumber}</b>}
        </div>
        <div className={styles.dash} />
        <div className={styles.center}><b>TAX INVOICE</b></div>
        <div className={styles.kv}><span>{receipt.invoiceNumber}</span><span>{formatDate(receipt.date)}</span></div>
        <div className={styles.kv}><span>Customer</span><span>{[customer.name, customer.phone].filter(Boolean).join(" ")}</span></div>
        <div className={styles.kv}><span>Cashier</span><span>{cashierName}</span></div>
        <div className={styles.dash} />
        <table>
          <thead>
            <tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr>
          </thead>
          <tbody>
            {lines.map(line => (
              <React.Fragment key={line.id}>
                <tr>
                  <td className={styles.wide} colSpan={4}>
                    {line.productName}
                    <small>{line.sku ? `${line.sku} · ` : ""}GST {line.gstRate}%</small>
                  </td>
                </tr>
                <tr>
                  <td />
                  <td>{line.quantity}</td>
                  <td>{money(line.sellingPrice, currency)}</td>
                  <td>{money(line.sellingPrice * line.quantity, currency)}</td>
                </tr>
              </React.Fragment>
            ))}
          </tbody>
        </table>
        <div className={styles.dash} />
        {rows.map(([label, value]) => (
          <div key={label} className={styles.kv}><span>{label}</span><span>{value}</span></div>
        ))}
        <div className={styles.slipTotal}><span>TOTAL</span><span>{money(receipt.grandTotal, currency)}</span></div>
        <div className={styles.kv}><span>Payment method</span><span>{receipt.paymentMode}</span></div>
        {splitLines.map((p, i) => (
          <div key={i} className={styles.kv}><span>{p.mode}</span><span>{money(p.amount, currency)}</span></div>
        ))}
        {isCredit && <div className={styles.kv}><span>Status</span><b>PAYMENT DUE</b></div>}
        <div className={styles.dash} />
        <div className={styles.center}>
          <b>Thank you for shopping with us!</b>
          <div>Please retain this bill for returns &amp; support.</div>
        </div>
      </article>
    );
  }

  return (
    <article className={styles.paper} data-sheet>
      {mark}
      <div className={styles.company}>{store.name}</div>
      <div className={styles.kind}>{BUSINESS_LINE}</div>
      {store.address && (
        <div className={styles.contact}>
          <span><MapPin size={14} />{store.address}</span>
        </div>
      )}
      <div className={styles.contact}>
        {store.phone && <span><Phone size={14} />{store.phone}</span>}
        {store.phone && store.gstNumber && <span className={styles.sep}>|</span>}
        {store.gstNumber && <span className={styles.gstin}>GSTIN: {store.gstNumber}</span>}
      </div>
      <div className={styles.rule} style={{ marginTop: 15 }} />
      <div className={styles.docTitle}>TAX INVOICE</div>
      <div className={styles.pair} style={{ marginTop: 13 }}>
        <div><small>Invoice Number</small><b className={styles.number}>{receipt.invoiceNumber}</b></div>
        <div><small>Date &amp; Time</small><b className={styles.date}>{formatDate(receipt.date)}</b></div>
      </div>
      <div className={styles.ruleSoft} style={{ marginTop: 10 }} />
      <div className={styles.pair} style={{ marginTop: 7 }}>
        <div>
          <small>Customer</small>
          <b>{customer.name}</b>
          {customer.phone && <small>{customer.phone}</small>}
        </div>
        <div><small>Cashier</small><b>{cashierName}</b></div>
      </div>
      <div className={styles.rule} style={{ marginTop: 12 }} />

      <table className={`${styles.items} ${lines.length > 8 ? styles.dense : ""}`}>
        <colgroup>
          <col style={{ width: 43 }} />
          <col />
          <col style={{ width: 70 }} />
          <col style={{ width: 112 }} />
          <col style={{ width: 78 }} />
          <col style={{ width: 109 }} />
        </colgroup>
        <thead>
          <tr>
            <th className={styles.num}>#</th>
            <th className={styles.item}>Item Description</th>
            <th className={styles.mid}>Qty</th>
            <th className={styles.price}>Unit Price</th>
            <th className={styles.mid}>GST</th>
            <th className={styles.total}>Line Total</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={line.id}>
              <td className={styles.num}>{index + 1}</td>
              <td className={styles.item}>
                <b>{line.productName}</b>
                {line.sku && <small>SKU: {line.sku}</small>}
                {line.discountPercent > 0 && <small>Discount {line.discountPercent}%</small>}
              </td>
              <td className={styles.mid}>{line.quantity}</td>
              <td className={styles.price}>{money(line.sellingPrice, currency)}</td>
              <td className={styles.mid}>{line.gstRate}%</td>
              <td className={styles.total}>{money(line.total, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className={styles.lower} data-keep>
        <div className={styles.paybox}>
          <i><CreditCard size={21} /></i>
          <div>
            <small>Payment Method</small>
            <b>{receipt.paymentMode}</b>
            {splitLines.map((p, i) => (
              <em key={i}>{p.mode} {money(p.amount, currency)}</em>
            ))}
            {isCredit && <em>Payment due</em>}
          </div>
        </div>
        <div className={styles.sums}>
          {rows.map(([label, value]) => (
            <div key={label}><span>{label}</span><span>{value}</span></div>
          ))}
          <div className={styles.grand}><span>Grand Total</span><span>{money(receipt.grandTotal, currency)}</span></div>
        </div>
      </div>
      <div data-keep>
        <div className={styles.endRule} />
        <div className={styles.thanks}>Thank you for shopping with us!</div>
        <div className={styles.keep}>Please retain this invoice for returns &amp; support.</div>
      </div>
    </article>
  );
}
