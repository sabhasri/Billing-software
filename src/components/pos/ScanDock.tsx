"use client";

// "Added" messages and the new item card. Neither stops the next scan.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { SaleItem } from "@/lib/store";
import type { ScanNotice } from "./useBarcodeBilling";
import { GstSelect, PriceInput } from "./UnsavedFields";
import { attributionFor } from "@/lib/barcode/providers/attribution";
import styles from "./barcode.module.css";

function lookedUpOn(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

type Details = NonNullable<SaleItem["product"]["details"]>;

const FIELD_NAMES = { brand: "Brand", quantity: "Size" } as const;

/** Where the details came from: the source of the name, brand and size, its licence, and a link. */
function Credits({ details, code, hasImage }: { details: Details; code: string; hasImage: boolean }) {
  const sources = details.fieldSources;
  const parts = sources
    ? ([["Name", sources.name], ["Brand", sources.brand], ["Size", sources.quantity]] as const).filter(([, s]) => !!s)
    : [];
  const distinct = new Set(parts.map(([, s]) => s));
  const date = lookedUpOn(details.retrievedAt);
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>
  );
  return (
    <div className={styles.credit}>
      {distinct.size > 1 && <div>{parts.map(([field, s]) => `${field}: ${s}`).join(" · ")}</div>}
      {[...(distinct.size ? distinct : new Set([details.source]))].map(source => {
        const a = attributionFor(source as string);
        if (!a) return <div key={source as string}>Details: {source}.</div>;
        const page = a.productPage?.(code);
        // A service with no open licence (UPCitemdb) is credited by name only.
        if (a.licenceUrl === a.url) return <div key={a.name}>Details: {link(a.url, a.name)} ({a.licence}).</div>;
        return (
          <div key={a.name}>
            Details: {link(a.url, a.name)} contributors, {link(a.licenceUrl, a.licence)}
            {page && <> · {link(page, "this product on " + a.name)}</>}
            {hasImage && a.imageLicence && a.imageLicenceUrl && <> · picture: {link(a.imageLicenceUrl, a.imageLicence)}</>}
          </div>
        );
      })}
      <div>{date ? `Looked up ${date}. ` : ""}Please check them.</div>
    </div>
  );
}

export default function ScanDock({
  atTop, notice, newItem, gstEnabled, canSave, money,
  onRetry, onDismiss, onName, onPrice, onGst, onMrp, onScanLabel, onRemove, onSave, onClose, newItemFromPhone,
}: {
  atTop: boolean;
  newItemFromPhone?: boolean;
  notice: ScanNotice | null;
  newItem: SaleItem | undefined;
  gstEnabled: boolean;
  canSave: boolean;
  money: (n: number) => string;
  onRetry: (code: string) => void;
  onDismiss: () => void;
  onName: (name: string) => void;
  onPrice: (price: number) => void;
  onGst: (rate: number) => void;
  /** A typed MRP. It is marked "Entered", never "Verified". */
  onMrp: (mrp: number) => void;
  /** Read the MRP from the printed label (camera). */
  onScanLabel?: () => void;
  onRemove: () => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const [typingMrp, setTypingMrp] = useState(false);
  const itemId = newItem?.product.id;
  // Another item's card always starts with the MRP box closed.
  useEffect(() => setTypingMrp(false), [itemId]);
  if (!notice && !newItem) return null;
  const item = newItem?.product;
  const mrp = item?.mrp ?? 0;
  const over = !!item && mrp > 0 && item.sellingPrice > mrp;

  return (
    <div className={`${styles.dock} ${atTop ? styles.dockTop : ""}`}>
      <div role="status">
        {notice?.kind === "added" && (
          <div className={styles.toast}>
            {notice.product.imageUrl && <img className={styles.thumb} src={notice.product.imageUrl} alt="" />}
            <div className={styles.grow}>
              <b>Added: {notice.product.name}{notice.quantity > 1 ? ` × ${notice.quantity}` : ""}</b>
              {notice.from && <span className={styles.from}>from phone</span>}
              <div className={styles.small}>
                {notice.code ? `${notice.code} · ` : ""}
                {gstEnabled ? `GST ${notice.product.gstRate}% · ` : ""}
                Stock left {notice.stockLeft} · In cart: {notice.inCart}
              </div>
            </div>
            <span className={styles.amount}>{money(notice.product.sellingPrice)}</span>
          </div>
        )}
        {notice?.kind === "error" && (
          <div className={styles.errorToast}>
            <span className={styles.grow}>{notice.message}{notice.from && <span className={styles.from}>from phone</span>}</span>
            <button type="button" className={styles.btn} onClick={onDismiss}>OK</button>
          </div>
        )}
        {notice?.kind === "retry" && (
          <div className={styles.errorToast}>
            <span className={styles.grow}>Could not check barcode {notice.code}. Nothing was added.</span>
            <button type="button" className={styles.btn} onClick={() => { onDismiss(); onRetry(notice.code); }}>Retry</button>
            <button type="button" className={styles.btn} onClick={onDismiss}>Close</button>
          </div>
        )}
      </div>

      {newItem && item && (
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <span>
              <b>{item.lookup === "none" ? "Unknown product" : "New item added to bill"}</b>{" "}
              <span className={styles.badge}>NOT SAVED</span>
              {newItemFromPhone && <span className={styles.from}>from phone</span>}
            </span>
            <button type="button" className={styles.btn} aria-label="Hide this card" onClick={onClose}><X size={13} /></button>
          </div>
          <div className={styles.small}>Barcode {item.sku}{newItem.quantity > 1 ? ` · quantity ${newItem.quantity}` : ""}</div>

          {item.lookup === "searching" && (
            <p className={styles.lookup} role="status"><span className={styles.spin} /> Looking up product…</p>
          )}
          {item.lookup === "none" && <p className={styles.lookupNote}>No product details found anywhere. Nothing is guessed. Type the details, or scan the label.</p>}
          {item.lookup === "busy" && <p className={styles.lookupNote}>The lookup is busy, so details were skipped for this item. You can still bill it.</p>}
          {item.lookup === "failed" && <p className={styles.lookupNote}>Could not look up details. You can still bill it.</p>}

          {item.lookup === "found" && item.details && (
            <div className={styles.found}>
              {item.imageUrl && <img className={styles.thumb} src={item.imageUrl} alt="" />}
              <div className={styles.grow}>
                <b>{item.brand ? `${item.brand}` : "Product found"}{item.details.quantity ? ` · ${item.details.quantity}` : ""}</b>
                <div className={styles.tags}>
                  {item.details.category && <span className={styles.tag}>{item.details.category}</span>}
                  {item.details.manufacturer && <span className={styles.tag}>{item.details.manufacturer}</span>}
                </div>
                {item.details.description && <div className={styles.small}>{item.details.description}</div>}
                <Credits details={item.details} code={item.sku} hasImage={!!item.imageUrl} />
                {(item.details.conflicts ?? []).map(conflict => (
                  <div key={conflict.field} className={styles.conflict} role="status">
                    {FIELD_NAMES[conflict.field]} differs:{" "}
                    {conflict.values.map(v => `${v.source} says “${v.value}”`).join("; ")}. Check the pack.
                  </div>
                ))}
                {item.details.alternatives.map(alt => (
                  <div key={alt.source} className={styles.small}>
                    {alt.source} says: &ldquo;{alt.name}&rdquo;
                    {alt.brand ? `, brand ${alt.brand}` : ""}{alt.quantity ? `, size ${alt.quantity}` : ""}{" "}
                    <button type="button" className={styles.link} onClick={() => onName(alt.name)}>Use this name</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <label>
            <span className={styles.label}>Item name</span>
            <input className={styles.field} value={item.name} maxLength={120} onChange={e => onName(e.target.value)} />
          </label>

          <div className={styles.priceRow}>
            <div>
              <span className={styles.label}>MRP</span>
              {typingMrp ? (
                <PriceInput plain value={mrp} label="MRP of new item" placeholder="₹ MRP" onChange={onMrp} />
              ) : (
                <div className={`${styles.mrpBox} ${over ? styles.mrpOver : ""}`}>
                  {mrp > 0 ? (
                    <>
                      {money(mrp)}
                      <span className={item.mrpStatus === "Verified" ? styles.okText : styles.warnText}>
                        {item.mrpStatus === "Verified" ? "✓ Verified from label" : "Entered, not verified"}
                      </span>
                    </>
                  ) : (
                    <>MRP unavailable<span className={styles.warnText}>Scan label or type it</span></>
                  )}
                </div>
              )}
            </div>
            <div>
              <span className={styles.label}>Selling price *</span>
              <PriceInput key={item.id} value={item.sellingPrice} label="Price of new item" onChange={onPrice} />
            </div>
            {gstEnabled && (
              <div>
                <span className={styles.label}>GST</span>
                <GstSelect value={item.gstRate} label="GST of new item" onChange={onGst} />
              </div>
            )}
          </div>

          {item.priceSuggested && item.sellingPrice > 0 && (
            <p className={styles.small}>Selling price is suggested from the verified MRP. You can change it.</p>
          )}
          {over && (
            <p className={styles.errText} role="alert">
              Selling price cannot be more than the MRP ({money(mrp)}). This item cannot be billed until it is fixed.
            </p>
          )}

          <div className={styles.cardButtons}>
            {onScanLabel && <button type="button" className={styles.btn} onClick={onScanLabel}>📷 Scan label</button>}
            <button type="button" className={styles.btn} onClick={() => setTypingMrp(v => !v)}>{typingMrp ? "Done" : "Type MRP"}</button>
            <button type="button" className={styles.btn} onClick={onRemove}>Remove</button>
            {canSave && (
              <button type="button" className={styles.btn} onClick={onSave}>Save Product (if you want)</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
