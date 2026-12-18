"use client";

// What happens to the bill when a barcode arrives, from a scanner, the scan box, the camera
// or a paired phone.
import { useEffect, useRef, useState } from "react";
import type { Product, SaleItem } from "@/lib/store";
import { cleanCode, isBadRead, matchProduct } from "@/lib/barcode/normalize";
import { perfAfterPaint, perfNow, perfSample } from "@/lib/perf";

type Stock = Record<string | number, Record<string, number>>;

// `from` is set when the scan came from the paired phone.
export type ScanNotice =
  | { kind: "added"; product: Product; code: string; quantity: number; inCart: number; stockLeft: number; from?: "phone" }
  | { kind: "error"; message: string; from?: "phone" }
  | { kind: "retry"; code: string; from?: "phone" };

/** What a scan did, so a phone can be told. */
export interface ScanOutcome {
  status: "added" | "unsaved" | "error";
  message: string;
}

interface Deps {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  cart: SaleItem[];
  setCart: (cart: SaleItem[]) => void;
  stock: Stock;
  setStock: React.Dispatch<React.SetStateAction<Stock>>;
  warehouse: string;
}

function unsavedProduct(code: string): Product {
  return {
    id: `unsaved:${code}`,
    name: `Item ${code}`.slice(0, 120),
    sku: code,
    barcode: code,
    category: "",
    unit: "Piece",
    purchasePrice: 0,
    sellingPrice: 0,
    gstRate: 0,
    stock: 0,
    minStock: 0,
    batchNo: "",
    expiryDate: "",
    status: "Active",
    unsaved: true,
  };
}

type NoticeInput =
  | Omit<Extract<ScanNotice, { kind: "added" }>, "from">
  | Omit<Extract<ScanNotice, { kind: "error" }>, "from">
  | Omit<Extract<ScanNotice, { kind: "retry" }>, "from">;

export function useBarcodeBilling(deps: Deps) {
  // Several scans can arrive before the screen redraws, so work from these, not from the closure.
  const latest = useRef(deps);
  latest.current = deps;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const source = useRef<"phone" | undefined>(undefined);

  const [notice, setNotice] = useState<ScanNotice | null>(null);
  const [newItemId, setNewItemId] = useState<string | null>(null);
  const [newItemFromPhone, setNewItemFromPhone] = useState(false);

  useEffect(() => {
    if (!notice || notice.kind === "retry") return;
    const timer = setTimeout(() => setNotice(null), notice.kind === "added" ? 3000 : 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const show = (n: NoticeInput) => setNotice({ ...n, from: source.current } as ScanNotice);

  const commit = (cart: SaleItem[]) => {
    latest.current = { ...latest.current, cart };
    latest.current.setCart(cart);
  };

  const stockOf = (id: Product["id"]) => latest.current.stock[id]?.[latest.current.warehouse] ?? 0;

  /** Keeps a product the server told us about, so the next scan of it is instant. */
  const remember = (product: Product, stock: Record<string, number>) => {
    const add = (list: Product[]) =>
      list.some(p => p.id === product.id)
        ? list.map(p => (p.id === product.id ? { ...p, ...product } : p))
        : [...list, product];
    latest.current = {
      ...latest.current,
      products: add(latest.current.products),
      stock: { ...latest.current.stock, [product.id]: stock },
    };
    latest.current.setProducts(add);
    latest.current.setStock(prev => ({ ...prev, [product.id]: stock }));
  };

  const fail = (message: string): ScanOutcome => {
    show({ kind: "error", message });
    return { status: "error", message };
  };

  const addSaved = (product: Product, quantity: number, code: string): ScanOutcome => {
    const { cart, warehouse } = latest.current;
    const available = stockOf(product.id);
    const inCart = cart.find(i => i.product.id === product.id)?.quantity ?? 0;
    if (inCart + quantity > available) {
      return fail(
        `Only ${available} ${product.unit} of ${product.name} left in ${warehouse}.` +
          (inCart ? ` ${inCart} already in the bill.` : "")
      );
    }
    const tCart = perfNow();
    commit(
      inCart
        ? cart.map(i => (i.product.id === product.id ? { ...i, quantity: i.quantity + quantity } : i))
        : [...cart, { product, quantity, discountPercent: 0 }]
    );
    perfSample("cart: known product put in the bill", tCart);
    perfAfterPaint("cart: known product shown on screen", tCart);
    show({ kind: "added", product, code, quantity, inCart: inCart + quantity, stockLeft: available - inCart - quantity });
    return { status: "added", message: `Added: ${product.name}${quantity > 1 ? ` × ${quantity}` : ""}` };
  };

  const updateUnsaved = (id: Product["id"], patch: Partial<Product>) => {
    commit(latest.current.cart.map(i => (i.product.id === id ? { ...i, product: { ...i.product, ...patch } } : i)));
  };

  /**
   * Sets the printed MRP of an unsaved item. A "Verified" MRP (confirmed from the label) also
   * suggests the selling price, but only while there is none yet. A typed ("Entered") MRP never does.
   */
  const setMrp = (id: Product["id"], mrp: number, status: "Verified" | "Entered", mrpSource: string) => {
    const line = latest.current.cart.find(i => i.product.id === id);
    if (!line) return;
    if (!(mrp > 0)) return updateUnsaved(id, { mrp: 0, mrpStatus: "", mrpSource: "" });
    // A price the cashier typed is never touched. A price that was only suggested follows a newly verified MRP.
    const suggest = status === "Verified" && (!(line.product.sellingPrice > 0) || !!line.product.priceSuggested);
    updateUnsaved(id, {
      mrp, mrpStatus: status, mrpSource,
      ...(suggest ? { sellingPrice: mrp, priceSuggested: true } : { priceSuggested: false }),
    });
  };

  /**
   * An MRP read from a label on the phone, for the unknown item with this barcode.
   * "Verified" only when the cashier confirmed a number the reader actually found on the label.
   */
  const applyLabel = (
    rawCode: string,
    data: { mrp: number; source: "ocr" | "typed" }
  ): ScanOutcome => {
    const code = cleanCode(rawCode);
    const line = latest.current.cart.find(i => i.product.unsaved && i.product.sku === code);
    if (!line) {
      const message = "No unknown item with this barcode is on the bill.";
      show({ kind: "error", message });
      return { status: "error", message };
    }
    const verified = data.source === "ocr";
    setMrp(line.product.id, data.mrp, verified ? "Verified" : "Entered", verified ? "Label OCR (confirmed by cashier)" : "Entered by cashier");
    source.current = "phone";
    setNewItemId(String(line.product.id));
    setNewItemFromPhone(true);
    return { status: "added", message: `MRP ₹${data.mrp} added to the bill${verified ? " (verified)" : ""}` };
  };

  /** Not in BillMaster: straight into the bill, then ask the internet for its name. */
  const addUnsaved = (code: string): ScanOutcome => {
    const product = unsavedProduct(code);
    const tCart = perfNow();
    commit([...latest.current.cart, { product: { ...product, lookup: "searching" }, quantity: 1, discountPercent: 0 }]);
    perfSample("cart: unknown item put in the bill", tCart);
    perfAfterPaint("cart: unknown item shown on screen", tCart);
    const tInternet = perfNow();
    setNewItemId(String(product.id));
    setNewItemFromPhone(source.current === "phone");
    setNotice(null);
    // Billing never waits for this: the item is already in the bill.
    fetch(`/api/pos/barcode/external?code=${encodeURIComponent(code)}`)
      .then(res => (res.ok ? res.json() : { state: "failed" }))
      .catch(() => ({ state: "failed" }))
      .then(json => {
        perfSample("lookup: internet details (does not block billing)", tInternet);
        const line = latest.current.cart.find(i => i.product.id === product.id);
        if (!line) return;
        if (json.state !== "found") {
          return updateUnsaved(product.id, { lookup: json.state === "none" ? "none" : json.state === "busy" ? "busy" : "failed" });
        }
        const info = json.info;
        updateUnsaved(product.id, {
          lookup: "found",
          // A name the cashier already typed is never replaced.
          // (The size is added to the name only when the name does not already say it.)
          ...(line.product.nameEdited
            ? {}
            : {
                name: (info.quantity && !info.name.toLowerCase().includes(info.quantity.toLowerCase())
                  ? `${info.name} ${info.quantity}`
                  : info.name
                ).trim().slice(0, 120),
              }),
          brand: info.brand,
          imageUrl: info.imageUrl || null,
          details: {
            quantity: info.quantity,
            category: info.category,
            description: info.description,
            manufacturer: info.manufacturer,
            source: info.source,
            retrievedAt: info.retrievedAt,
            alternatives: json.alternatives ?? [],
            fieldSources: info.fieldSources,
            conflicts: json.conflicts ?? [],
          },
        });
      });
    return { status: "unsaved", message: "Unknown barcode. Added to the bill; type its price on the POS." };
  };

  /**
   * Everything that needs no network: a bad read, a missing warehouse, another of an unknown item
   * already in the bill, or a product BillMaster already holds. Returns null when the server must be asked.
   */
  const handleLocal = (raw: string): ScanOutcome | null => {
    const code = cleanCode(raw);
    if (!code) return { status: "error", message: "Barcode was not read correctly. Scan again." };
    if (!latest.current.warehouse) return fail("Select a warehouse before scanning.");

    const waiting = latest.current.cart.find(i => i.product.unsaved && i.product.sku === code);
    if (waiting) {
      commit(latest.current.cart.map(i => (i === waiting ? { ...i, quantity: i.quantity + 1 } : i)));
      setNewItemId(String(waiting.product.id));
      setNewItemFromPhone(source.current === "phone");
      return { status: "unsaved", message: "Unknown item. Quantity increased." };
    }

    const tLocal = perfNow();
    const local = matchProduct(
      latest.current.products.filter(p => p.status === "Active"),
      code
    );
    perfSample("lookup: product list already in the POS (memory)", tLocal);
    return local ? addSaved(local.product, local.packSize, code) : null;
  };

  // Barcodes being checked on the server right now. A second scan of the same code shares the answer.
  const asking = useRef(new Map<string, Promise<any>>());

  const askServer = (code: string): Promise<any> => {
    let pending = asking.current.get(code);
    if (!pending) {
      const tServer = perfNow();
      pending = fetch(`/api/pos/barcode?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(5000) })
        .then(res => {
          if (!res.ok) throw new Error("lookup failed");
          return res.json();
        })
        .then(json => {
          perfSample("lookup: BillMaster server check", tServer);
          return json;
        })
        .finally(() => asking.current.delete(code));
      asking.current.set(code, pending);
    }
    return pending;
  };

  /** The rest of a scan, once the server has answered. Runs in scan order. */
  const handleServer = async (raw: string, lookup: Promise<any>, from?: "phone"): Promise<ScanOutcome> => {
    const code = cleanCode(raw);
    let json: any;
    try {
      json = await lookup;
    } catch {
      // Not knowing is different from not existing, so nothing is added.
      source.current = from;
      show({ kind: "retry", code });
      return { status: "error", message: "Could not check this barcode. Scan again." };
    }
    source.current = from;

    // An earlier scan of the same code may have been added while we waited.
    const again = handleLocal(raw);
    if (again) return again;

    if (json.inactive) return fail(`${json.name} is inactive. It cannot be billed.`);
    if (json.found) {
      remember(json.product, json.stock);
      return addSaved(json.product, json.packSize, code);
    }
    if (isBadRead(code)) return fail("Barcode not read correctly. Scan again.");
    if (code.length < 4) return fail(`No product for "${code}".`);
    return addUnsaved(code);
  };

  const run = (code: string, from?: "phone") => {
    const queued = perfNow();
    // A product BillMaster already holds needs no network, so it goes into the bill at once,
    // even if earlier scans are still waiting for the server.
    source.current = from;
    const quick = handleLocal(code);
    if (quick) {
      perfSample("scan: whole handling (known product, no network)", queued);
      return Promise.resolve(quick);
    }
    // Ask the server now. Scans still reach the bill in the order they were made.
    const lookup = askServer(cleanCode(code));
    lookup.catch(() => {});
    const job = queue.current.then(async () => {
      perfSample("queue: waited behind earlier scans", queued);
      const began = perfNow();
      try {
        return await handleServer(code, lookup, from);
      } finally {
        perfSample("scan: whole handling (needed the server)", began);
      }
    });
    queue.current = job.catch(err => console.error("Scan failed:", err));
    return job;
  };

  /** A scan from a scanner, the scan box or the camera. */
  const scan = (code: string) => {
    run(code).catch(() => {});
  };

  /** A scan from the paired phone. Tells the caller what happened. */
  const scanFromPhone = (code: string): Promise<ScanOutcome> =>
    run(code, "phone").catch(() => ({ status: "error", message: "The POS could not add this item." }));

  /** Swaps an unsaved line for the product it was just saved as, or linked to. */
  const replaceLine = (oldId: Product["id"], product: Product, stock: Record<string, number>, packSize: number) => {
    remember(product, stock);
    const { cart } = latest.current;
    const old = cart.find(i => i.product.id === oldId);
    if (!old) return;
    source.current = undefined;
    const quantity = old.quantity * packSize;
    const existing = cart.find(i => i.product.id === product.id);
    commit(
      existing
        ? cart
            .filter(i => i.product.id !== oldId)
            .map(i => (i.product.id === product.id ? { ...i, quantity: i.quantity + quantity } : i))
        : cart.map(i => (i.product.id === oldId ? { product, quantity, discountPercent: old.discountPercent } : i))
    );
    setNewItemId(null);
    const total = quantity + (existing?.quantity ?? 0);
    if (total > stockOf(product.id)) {
      show({
        kind: "error",
        message: `${product.name}: ${total} in the bill but only ${stockOf(product.id)} in stock. Change the quantity.`,
      });
    } else {
      show({ kind: "added", product, code: "", quantity, inCart: total, stockLeft: stockOf(product.id) - total });
    }
  };

  return {
    scan,
    scanFromPhone,
    notice,
    dismissNotice: () => setNotice(null),
    newItemId,
    newItemFromPhone,
    closeNewItem: () => setNewItemId(null),
    updateUnsaved,
    setMrp,
    applyLabel,
    replaceLine,
  };
}
