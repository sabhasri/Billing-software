"use client";

// Extra barcodes in the product Edit popup. It sits inside the product form, so every button
// is type="button" and Enter is handled here.
import { useEffect, useState } from "react";
import { Barcode, Trash2 } from "lucide-react";

interface Row {
  id: string;
  code: string;
  barcodeType: string;
  packSize: number;
}

export default function ProductBarcodesPanel({ productId, canEdit }: { productId: string; canEdit: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mainBarcode, setMainBarcode] = useState("");
  const [code, setCode] = useState("");
  const [packSize, setPackSize] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setRows(null);
    setError("");
    fetch(`/api/products/${productId}/barcodes`)
      .then(async res => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        if (!active) return;
        setMainBarcode(json.mainBarcode);
        setRows(json.barcodes);
      })
      .catch(err => active && setError(err.message || "Could not load barcodes."));
    return () => {
      active = false;
    };
  }, [productId]);

  const add = async () => {
    if (busy || !code.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/products/${productId}/barcodes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim(), packSize: Number(packSize) || 1 }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setRows(prev => [...(prev || []), json.barcode]);
      setCode("");
      setPackSize("1");
    } catch (err: any) {
      setError(err.message || "Barcode was not saved.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: Row) => {
    if (!confirm(`Remove barcode ${row.code}?`)) return;
    setError("");
    const res = await fetch(`/api/products/${productId}/barcodes?barcodeId=${row.id}`, { method: "DELETE" });
    if (res.ok) setRows(prev => (prev || []).filter(r => r.id !== row.id));
    else setError((await res.json().catch(() => ({}))).error || "Barcode was not removed.");
  };

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    add();
  };

  const field = "px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500";

  return (
    <div className="col-span-1 sm:col-span-2 bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
      <p className="text-[11px] font-black uppercase text-slate-800 flex items-center gap-1.5">
        <Barcode size={15} className="text-violet-600" />
        More barcodes for this product
      </p>
      <p className="text-[11px] text-slate-500 font-semibold">
        Main barcode: {mainBarcode || "none"}. Pack size is how many units one scan adds. Changes here are saved at once.
      </p>

      {rows === null && !error && <p className="text-xs text-slate-500">Loading...</p>}
      {rows?.map(row => (
        <div key={row.id} className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold">
          <span className="flex-1 min-w-0 truncate font-mono" title={row.code}>{row.code}</span>
          <span className="text-slate-500">{row.barcodeType}</span>
          <span className="text-slate-500">Pack of {row.packSize}</span>
          {canEdit && (
            <button type="button" aria-label={`Remove barcode ${row.code}`} onClick={() => remove(row)} className="text-rose-600 cursor-pointer">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      ))}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${field} flex-1 min-w-[160px]`} value={code} onChange={e => setCode(e.target.value)} onKeyDown={onEnter} placeholder="Scan or type a barcode" aria-label="New barcode number" />
          <input className={`${field} w-20`} type="number" min={1} value={packSize} onChange={e => setPackSize(e.target.value)} onKeyDown={onEnter} aria-label="Pack size" title="Pack size" />
          <button type="button" onClick={add} disabled={busy || !code.trim()} className="px-3 py-1.5 bg-violet-600 text-white rounded-xl text-xs font-black disabled:opacity-40 cursor-pointer">
            {busy ? "Adding..." : "+ Add barcode"}
          </button>
        </div>
      )}
      {error && <p className="text-xs font-bold text-rose-600" role="alert">{error}</p>}
    </div>
  );
}
