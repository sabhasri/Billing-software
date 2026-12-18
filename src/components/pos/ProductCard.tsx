"use client";

import React, { useState } from "react";
import { Minus, Plus, ShoppingCart } from "lucide-react";
import styles from "./ProductCard.module.css";

export interface ProductCardProps {
  name: string;
  sku: string;
  imageUrl?: string | null;
  priceText: string;
  stock: number;
  minStock: number;
  unit?: string;
  outOfStock: boolean;
  /** How many of this product are already in the cart. */
  inCart: number;
  fallbackIcon: React.ElementType;
  /** Adds the chosen quantity to the bill. */
  onAdd: (quantity: number) => void;
}

export default function ProductCard({
  name, sku, imageUrl, priceText, stock, minStock, unit, outOfStock, inCart,
  fallbackIcon: FallbackIcon, onAdd,
}: ProductCardProps) {
  const [quantity, setQuantity] = useState(1);
  const [brokenImage, setBrokenImage] = useState(false);

  const limit = Math.max(1, stock);
  const choose = (next: number) => setQuantity(Math.min(limit, Math.max(1, Math.floor(next) || 1)));
  const add = () => {
    if (outOfStock) return;
    onAdd(Math.min(quantity, limit));
    setQuantity(1);
  };
  const low = !outOfStock && stock <= minStock;
  const unitText = unit && stock !== 1 && unit.toLowerCase() !== "piece" ? ` ${unit}` : "";
  // Clicks on the controls must not also count as a click on the card.
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className={styles.slot}>
      <div className={`${styles.card} ${outOfStock ? styles.out : ""}`} onClick={add} title={name}>
        <div className={styles.head}>
          <div className={styles.photo}>
            {imageUrl && !brokenImage ? (
              <img
                src={imageUrl}
                alt=""
                ref={el => { if (el?.complete && el.naturalWidth === 0) setBrokenImage(true); }}
                onError={() => setBrokenImage(true)}
              />
            ) : (
              <FallbackIcon size={26} strokeWidth={1.5} />
            )}
          </div>
          <div className={styles.info}>
            <p className={styles.name}>{name}</p>
            <p className={styles.sku}>{sku}</p>
            <p className={styles.price}>{priceText}</p>
          </div>
        </div>

        <div className={styles.badges}>
          <span className={`${styles.stock} ${outOfStock ? styles.stockOut : low ? styles.stockLow : ""}`}>
            {outOfStock ? "Out of stock" : `${stock}${unitText} in stock`}
          </span>
          {inCart > 0 && <span className={styles.inCart}>{inCart} in cart</span>}
        </div>

        <div className={styles.footer}>
          <div className={styles.stepper} onClick={stop}>
            <button type="button" aria-label={`Fewer ${name}`} disabled={outOfStock || quantity <= 1} onClick={() => choose(quantity - 1)}>
              <Minus size={13} strokeWidth={2.4} />
            </button>
            <input
              type="number"
              min={1}
              max={limit}
              value={quantity}
              disabled={outOfStock}
              aria-label={`Quantity of ${name}`}
              onChange={e => choose(Number(e.target.value))}
              onFocus={e => e.currentTarget.select()}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            />
            <button type="button" aria-label={`More ${name}`} disabled={outOfStock || quantity >= limit} onClick={() => choose(quantity + 1)}>
              <Plus size={13} strokeWidth={2.4} />
            </button>
          </div>
          <button type="button" className={styles.add} disabled={outOfStock} aria-label={`Add ${name} to bill`} onClick={e => { stop(e); add(); }}>
            <ShoppingCart size={14} strokeWidth={2.1} />
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
