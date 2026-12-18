"use client";

// Opens only when "Save" is pressed on a new item. Saves it as a product, or links its barcode
// to a product that already exists. The item stays on the bill either way.
import { useState } from "react";
import type { Product, SaleItem } from "@/lib/store";
import { detectType } from "@/lib/barcode/normalize";
import { GST_CHOICES } from "./UnsavedFields";
import styles from "./barcode.module.css";

export default function RegisterProductModal({
  line, categories, warehouse, products, canLink, onDone, onClose,
}: {
  line: SaleItem;
  categories: string[];
  warehouse: { id: string; name: string } | undefined;
  products: Product[];
  canLink: boolean;
  onDone: (product: Product, stock: Record<string, number>, packSize: number) => void;
  onClose: () => void;
}) {
  const item = line.product;
  const code = item.sku;
  const [linking, setLinking] = useState(false);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: item.name === `Item ${code}` ? "" : item.name,
    brand: item.brand || "",
    sku: "",
    category: "",
    unit: "Piece",
    purchasePrice: "",
    sellingPrice: item.sellingPrice ? String(item.sellingPrice) : "",
    mrp: item.mrp && item.mrp > 0 ? String(item.mrp) : "",
    description: item.details?.description || "",
    gstRate: String(item.gstRate),
    openingStock: "",
    batchNumber: "",
    expiryDate: "",
    packSize: "1",
  });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  const packSize = Math.max(1, Math.floor(Number(form.packSize)) || 1);
  const needed = line.quantity * packSize;
  const matches = search.trim()
    ? products
        .filter(p => `${p.name} ${p.sku}`.toLowerCase().includes(search.trim().toLowerCase()))
        .slice(0, 8)
    : [];

  const send = async (url: string, body: object) => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Not saved.");
      onDone(json.product, json.stock, packSize);
    } catch (err: any) {
      // What was typed stays, so it can be corrected and saved again.
      setError(err.message || "Not saved. Check the connection and try again.");
      setSaving(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (linking) {
      if (!chosen) return setError("Choose a product from the list.");
      return send(`/api/products/${chosen.id}/barcodes`, { code, barcodeType: detectType(code), packSize });
    }
    if (!warehouse) return setError("Select a warehouse first.");
    if (!form.name.trim() || !form.category.trim()) return setError("Product name and category are required.");
    if (form.purchasePrice === "" || !(Number(form.sellingPrice) > 0)) {
      return setError("Enter the purchase price and the selling price.");
    }
    if (form.mrp !== "" && !(Number(form.mrp) > 0)) return setError("MRP must be more than zero, or empty.");
    if (form.mrp !== "" && Number(form.sellingPrice) > Number(form.mrp)) {
      return setError(`Selling price cannot be more than the MRP (₹${Number(form.mrp)}).`);
    }
    if (form.openingStock === "" || Number(form.openingStock) < needed) {
      return setError(`Stock must be at least ${needed}, because ${needed} are on this bill.`);
    }
    send("/api/pos/barcode/register", {
      code,
      barcodeType: detectType(code),
      packSize,
      name: form.name.trim(),
      brand: form.brand.trim() || undefined,
      sku: form.sku.trim() || undefined,
      category: form.category.trim(),
      unit: form.unit.trim(),
      purchasePrice: Number(form.purchasePrice),
      sellingPrice: Number(form.sellingPrice),
      ...(form.mrp !== "" && {
        mrp: Number(form.mrp),
        // Changing the MRP in this form makes it a typed one again.
        mrpStatus: Number(form.mrp) === item.mrp ? item.mrpStatus || "Entered" : "Entered",
        mrpSource: Number(form.mrp) === item.mrp ? item.mrpSource || "Entered by cashier" : "Entered by cashier",
      }),
      description: form.description.trim() || undefined,
      dataSource: item.details?.source,
      dataRetrievedAt: item.details?.retrievedAt,
      gstRate: Number(form.gstRate),
      openingStock: Number(form.openingStock),
      warehouseId: warehouse.id,
      batchNumber: form.batchNumber.trim() || undefined,
      expiryDate: form.expiryDate || undefined,
      imageUrl: item.imageUrl || undefined,
    });
  };

  const input = (
    label: string,
    key: keyof typeof form,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    wide = false
  ) => (
    <label className={wide ? styles.wide : undefined}>
      <span className={styles.label}>{label}</span>
      <input className={styles.field} value={form[key]} onChange={set(key)} autoComplete="off" {...props} />
    </label>
  );

  return (
    <div className={styles.modalBack}>
      <form className={styles.modal} role="dialog" aria-label="Save to Products" onSubmit={submit}>
        <div className={styles.modalHead}>
          <b>{linking ? "Link to a product you already have" : "Save to Products"}</b>
          <span>Barcode {code} · the item stays on this bill</span>
        </div>

        <div className={styles.modalBody}>
          {linking ? (
            <>
              <input
                className={styles.field}
                value={search}
                onChange={e => { setSearch(e.target.value); setChosen(null); }}
                placeholder="Search by product name or SKU"
                aria-label="Search products to link"
                autoFocus
              />
              <div className={styles.results}>
                {matches.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    className={chosen?.id === p.id ? styles.resultOn : styles.result}
                    aria-pressed={chosen?.id === p.id}
                    onClick={() => setChosen(p)}
                  >
                    <b>{p.name}</b>
                    <span className={styles.small}>{p.sku}</span>
                  </button>
                ))}
                {search.trim() && matches.length === 0 && <p className={styles.small}>No product found.</p>}
              </div>
              {input("Pack size (units added by one scan)", "packSize", { type: "number", min: 1 })}
              <p className={styles.small}>The product&apos;s own price will be used on this bill.</p>
            </>
          ) : (
            <>
              <div className={styles.grid}>
                {input("Product name *", "name", { maxLength: 200 }, true)}
                {input("Brand", "brand")}
                {input("SKU", "sku", { placeholder: "Auto if empty" })}
                {input("Category *", "category", { list: "pos-register-categories" })}
                {input("Unit *", "unit")}
                {input("Purchase price *", "purchasePrice", { type: "number", min: 0, step: "0.01" })}
                {input("MRP (printed)", "mrp", { type: "number", min: 0, step: "0.01", placeholder: "Not known" })}
                {input("Selling price *", "sellingPrice", { type: "number", min: 0, step: "0.01" })}
                <label>
                  <span className={styles.label}>GST % *</span>
                  <select className={styles.field} value={form.gstRate} onChange={set("gstRate")}>
                    {GST_CHOICES.map(rate => <option key={rate} value={rate}>{rate}%</option>)}
                  </select>
                </label>
                {input("Stock you have now *", "openingStock", { type: "number", min: 0, placeholder: `At least ${needed}` })}
                <label className={styles.wide}>
                  <span className={styles.label}>Warehouse</span>
                  <input className={styles.field} value={warehouse?.name || ""} readOnly />
                </label>
                {input("Batch number", "batchNumber", { placeholder: "Optional" })}
                {input("Expiry date", "expiryDate", { type: "date" })}
                {input("Pack size", "packSize", { type: "number", min: 1 })}
              </div>
              <datalist id="pos-register-categories">
                {categories.map(c => <option key={c} value={c} />)}
              </datalist>
              {(item.mrp ?? 0) > 0 && (
                <p className={styles.small}>
                  MRP: {item.mrpStatus === "Verified" ? "verified from the label" : "entered by the cashier, not verified"}
                  {item.mrpSource ? ` (${item.mrpSource})` : ""}.
                  {item.details ? ` Details from ${item.details.source}.` : ""}
                </p>
              )}
              {packSize > 1 && (
                <p className={styles.small}>
                  Price and stock are for one single unit. One scan of this barcode adds {packSize} units.
                </p>
              )}
            </>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </div>

        <div className={styles.modalFoot}>
          {canLink && (
            <button type="button" className={styles.link} onClick={() => { setLinking(v => !v); setError(""); }}>
              {linking ? "Save as a new product instead" : "This is a product I already have"}
            </button>
          )}
          <button type="button" className={styles.btn} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className={styles.royal} disabled={saving}>
            {saving ? "Saving..." : linking ? "Link Barcode" : "Save Product"}
          </button>
        </div>
      </form>
    </div>
  );
}
