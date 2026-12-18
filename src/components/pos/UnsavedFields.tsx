"use client";

// Price and GST boxes for an item that is not saved to Products.
import { useEffect, useState } from "react";
import styles from "./barcode.module.css";

export const GST_CHOICES = [0, 3, 5, 12, 18, 28, 40];

export function PriceInput({
  value, label, onChange, placeholder = "₹ price", plain = false,
}: {
  value: number;
  label: string;
  onChange: (n: number) => void;
  placeholder?: string;
  /** No purple "needs a value" frame (for boxes that may stay empty, like MRP). */
  plain?: boolean;
}) {
  const [text, setText] = useState(value ? String(value) : "");

  // The same line can be edited in two places (card and cart).
  useEffect(() => {
    setText(current => ((Number(current) || 0) === value ? current : value ? String(value) : ""));
  }, [value]);

  return (
    <input
      className={`${styles.field} ${styles.price} ${value > 0 || plain ? "" : styles.priceMissing}`}
      value={text}
      placeholder={placeholder}
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      onChange={e => {
        if (!/^\d{0,7}(\.\d{0,2})?$/.test(e.target.value)) return;
        setText(e.target.value);
        onChange(Number(e.target.value) || 0);
      }}
      onKeyDown={e => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

export function GstSelect({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  return (
    <select className={styles.gst} value={value} aria-label={label} onChange={e => onChange(Number(e.target.value))}>
      {GST_CHOICES.map(rate => (
        <option key={rate} value={rate}>{rate}%</option>
      ))}
    </select>
  );
}
