"use client";

// USB and Bluetooth scanners type like a keyboard, only much faster, and finish with Enter
// (or Tab). This notices such a burst anywhere on the page, so the scan box need not be focused.
import { useEffect, useRef, type RefObject } from "react";

export type ScanSuffix = "Enter" | "Tab";

// Typing by hand is slower than this. Once three characters have arrived that fast it is a
// scanner, so a short hiccup (common over Bluetooth) must not cut the code in half.
const START_GAP_MS = 50;
const MAX_GAP_MS = 100;
const MAX_SUFFIX_GAP_MS = 100;
const MIN_LENGTH = 4;

/** Puts a text field back to what it held before the scanner typed into it. */
function restore(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export function useScanner(options: {
  suffix: ScanSuffix;
  /** True while a popup is open: the scan is dropped so it cannot press a button in the popup. */
  blocked: boolean;
  /** The scan box handles its own input. */
  scanBox: RefObject<HTMLInputElement | null>;
  onScan: (code: string) => void;
}) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    let text = "";
    let lastAt = 0;
    let field: HTMLInputElement | HTMLTextAreaElement | null = null;
    let before = "";

    const onKey = (e: KeyboardEvent) => {
      const { suffix, blocked, scanBox, onScan } = latest.current;
      if (e.ctrlKey || e.metaKey || e.altKey || e.target === scanBox.current) {
        text = "";
        return;
      }
      // Some browsers send key events with no key (for example when a field is autofilled). Not a scan.
      if (typeof e.key !== "string") return;
      if (e.key === "Shift") return; // scanners press it for capital letters

      if (e.key.length === 1) {
        if (!text || e.timeStamp - lastAt > (text.length < 3 ? START_GAP_MS : MAX_GAP_MS)) {
          text = "";
          const target = e.target;
          field = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : null;
          before = field?.value ?? "";
        }
        text += e.key;
        lastAt = e.timeStamp;
        return;
      }

      if (e.key === suffix && text.length >= MIN_LENGTH && e.timeStamp - lastAt <= MAX_SUFFIX_GAP_MS) {
        e.preventDefault();
        e.stopPropagation();
        if (field) restore(field, before);
        if (!blocked) onScan(text);
      }
      text = "";
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}
