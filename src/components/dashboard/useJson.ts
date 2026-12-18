"use client";

import { useEffect, useState } from "react";

/** Reads a JSON address. Pass null to skip it, e.g. when the user may not see that section. */
export function useJson<T>(url: string | null, refreshKey: number) {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string }>({ url: null, data: null, error: "" });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || json.message || "Could not load");
        setState({ url, data: json, error: "" });
        setLoading(false);
      } catch (e: any) {
        if (e.name === "AbortError") return;
        setState(previous => ({ url, data: previous.url === url ? previous.data : null, error: e.message || "Could not load" }));
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [url, refreshKey]);

  // Never show figures that belong to a different range from the one now selected.
  const current = url !== null && state.url === url;
  return { data: current ? state.data : null, error: current ? state.error : "", loading: url !== null && loading };
}
