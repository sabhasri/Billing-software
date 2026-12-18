"use client";

// Scan label: take a picture of the printed label, read the MRP on this device, and let the
// cashier check it. The picture never leaves the device. Nothing is accepted without "Use this MRP".
import { useEffect, useRef, useState } from "react";
import { prepare, readText, stopReader } from "@/lib/barcode/ocr";
import { readLabel, type Certainty, type LabelReading, type MrpCandidate } from "@/lib/barcode/mrpParser";
import styles from "./labelScanner.module.css";

export interface LabelResult {
  mrp: number;
  /** "ocr": the number is as read from the label (or picked from its lines). "typed": the cashier typed or changed it. */
  source: "ocr" | "typed";
  certainty: Certainty | "typed";
  /** The label line the number came from (short), for the record */
  text: string;
  packSize: string | null;
}

type Step = "aim" | "reading" | "check";

const WORDS: Record<Certainty, string> = { high: "High confidence", medium: "Medium confidence", low: "Low confidence: please check" };

/** The first price-like number in a line of label text. */
function numberIn(text: string): number | null {
  const m = /(\d{1,3}(?:,\d{2,3})+|\d+)(?:\s?\.\s?(\d{1,2}))?/.exec(text.replace(/[^\d.,\s]/g, " "));
  if (!m) return null;
  const value = Number(`${m[1].replace(/,/g, "")}${m[2] ? "." + m[2] : ""}`);
  return value > 0 && value < 1_000_000 ? value : null;
}

export default function LabelScanner({
  onDone, onCancel,
}: {
  onDone: (result: LabelResult) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>("aim");
  const [problem, setProblem] = useState("");
  const [progress, setProgress] = useState({ status: "Starting…", fraction: 0 });
  const [reading, setReading] = useState<LabelReading | null>(null);
  const [text, setText] = useState(""); // the MRP box
  const [picked, setPicked] = useState<{ value: number; line: string } | null>(null);

  // The camera runs only while aiming.
  useEffect(() => {
    if (step !== "aim") return;
    let stopped = false;
    let stream: MediaStream | null = null;
    (async () => {
      setProblem("");
      if (!navigator.mediaDevices?.getUserMedia) {
        return setProblem("This browser cannot use the camera here. The camera needs a secure https address. You can type the MRP instead.");
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        const video = videoRef.current;
        if (stopped || !video) return stream.getTracks().forEach(t => t.stop());
        video.srcObject = stream;
        await video.play();
        const track = stream.getVideoTracks()[0];
        const capabilities: any = track.getCapabilities?.() ?? {};
        if (capabilities.focusMode?.includes?.("continuous")) {
          track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }).catch(() => {});
        }
      } catch (err: any) {
        if (stopped) return;
        setProblem(
          err?.name === "NotAllowedError"
            ? "Camera permission is off. Allow the camera for this site, or type the MRP instead."
            : err?.name === "NotFoundError"
            ? "No camera was found. You can type the MRP instead."
            : "The camera could not be started. You can type the MRP instead."
        );
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach(t => t.stop());
    };
  }, [step]);

  // The reader is freed when this window closes.
  useEffect(() => () => void stopReader(), []);

  const capture = async () => {
    const video = videoRef.current;
    const guide = guideRef.current;
    if (!video || !guide || !video.videoWidth) return;
    setStep("reading");
    setProgress({ status: "Starting…", fraction: 0 });
    try {
      // The box on screen is cut out of the video picture (the video fills the view and is cropped to fit).
      const view = video.getBoundingClientRect();
      const box = guide.getBoundingClientRect();
      const scale = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
      const offsetX = (video.videoWidth * scale - view.width) / 2;
      const offsetY = (video.videoHeight * scale - view.height) / 2;
      const crop = {
        x: Math.max(0, (box.left - view.left + offsetX) / scale),
        y: Math.max(0, (box.top - view.top + offsetY) / scale),
        w: Math.min(video.videoWidth, box.width / scale),
        h: Math.min(video.videoHeight, box.height / scale),
      };
      const picture = prepare(video, crop);
      const lines = await readText(picture, (status, fraction) => setProgress({ status, fraction }));
      const result = readLabel(lines);
      setReading(result);
      setPicked(null);
      setText(result.candidates[0] && !result.ambiguous ? String(result.candidates[0].value) : "");
      setStep("check");
    } catch (err) {
      console.error("Label reading failed:", err);
      setReading({ candidates: [], ambiguous: false, packSize: null, lines: [] });
      setProblem("The label could not be read. Try again, or type the MRP.");
      setText("");
      setStep("check");
    }
  };

  const typed = Number(text);
  const validTyped = text !== "" && Number.isFinite(typed) && typed > 0 && typed < 1_000_000;
  const chosen: MrpCandidate | undefined = reading?.candidates.find(c => c.value === typed);

  const confirm = () => {
    if (!validTyped) return;
    // "ocr" only when the number is exactly what the label gave (a candidate, or a line the cashier picked).
    const fromLabel = chosen ? { text: chosen.line, certainty: chosen.certainty } : picked && picked.value === typed ? { text: picked.line, certainty: "medium" as const } : null;
    onDone({
      mrp: Math.round(typed * 100) / 100,
      source: fromLabel ? "ocr" : "typed",
      certainty: fromLabel ? fromLabel.certainty : "typed",
      text: (fromLabel?.text ?? "").slice(0, 200),
      packSize: reading?.packSize ?? null,
    });
  };

  const top = reading?.candidates[0];
  const shownCertainty: Certainty | "unsure" = !reading || reading.candidates.length === 0 || reading.ambiguous ? "unsure" : top!.certainty;

  return (
    <div className={styles.back}>
      <div className={styles.sheet} role="dialog" aria-label="Scan label">
        <div className={styles.head}>
          {step === "check" ? "Check the MRP" : "Scan label"}
          <button type="button" className={styles.btn} style={{ height: 30, padding: "0 12px" }} onClick={onCancel}>Cancel</button>
        </div>

        {step === "aim" && (
          <>
            <div className={styles.view}>
              <video ref={videoRef} playsInline muted />
              <div ref={guideRef} className={styles.guide} />
              <p className={styles.hint}>Put the MRP line inside the box. Keep still, 15–20 cm away.</p>
            </div>
            <div className={styles.body}>
              {problem ? (
                <>
                  <p className={styles.error} role="alert">{problem}</p>
                  <button type="button" className={styles.btn} onClick={() => { setReading({ candidates: [], ambiguous: false, packSize: null, lines: [] }); setStep("check"); }}>Type the MRP</button>
                </>
              ) : (
                <p className={styles.small}>Tip: avoid glare and shiny reflections. Press the picture button when the text looks sharp.</p>
              )}
              <p className={styles.small}>🔒 The picture is read on this device and is never uploaded.</p>
            </div>
            <div className={styles.foot}>
              <button type="button" className={styles.royal} onClick={capture} disabled={!!problem}>Take picture</button>
            </div>
          </>
        )}

        {step === "reading" && (
          <div className={styles.body} role="status">
            <p><b>Reading the label…</b></p>
            <div className={styles.bar}><i style={{ width: `${Math.round(progress.fraction * 100)}%` }} /></div>
            <p className={styles.small}>{progress.status}. The first time takes longer, while the reader loads.</p>
          </div>
        )}

        {step === "check" && reading && (
          <>
            <div className={styles.body}>
              {problem && <p className={styles.error} role="alert">{problem}</p>}
              <span className={`${styles.badge} ${styles[shownCertainty]}`}>
                {shownCertainty === "unsure" ? (reading.ambiguous ? "Two prices found: choose one" : "Not sure: nothing found") : WORDS[shownCertainty]}
              </span>

              {chosen && (
                <>
                  <span className={styles.small}>Found on the label:</span>
                  <div className={styles.snip}>{chosen.line}</div>
                </>
              )}

              {reading.candidates.length > 1 && (
                <div className={styles.chips} role="group" aria-label="Prices found">
                  {reading.candidates.map(c => (
                    <button key={c.value} type="button" className={c.value === typed ? styles.chipOn : styles.chip} onClick={() => setText(String(c.value))}>
                      ₹ {c.value}
                    </button>
                  ))}
                </div>
              )}

              {reading.candidates.length === 0 && reading.lines.length > 0 && (
                <>
                  <span className={styles.small}>These lines were read. Tap the line with the MRP, or type it.</span>
                  <div className={styles.lines}>
                    {reading.lines.slice(0, 12).map((line, i) => {
                      const value = numberIn(line);
                      return (
                        <button
                          key={i}
                          type="button"
                          className={picked?.line === line ? styles.lineOn : styles.line}
                          disabled={value === null}
                          onClick={() => value !== null && (setPicked({ value, line }), setText(String(value)))}
                        >
                          {line}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <label>
                <span className={styles.label}>MRP (₹) {chosen ? "" : "— typed by you"}</span>
                <input
                  className={styles.money}
                  value={text}
                  inputMode="decimal"
                  aria-label="MRP"
                  placeholder="₹"
                  onChange={e => /^\d{0,7}(\.\d{0,2})?$/.test(e.target.value) && setText(e.target.value)}
                />
              </label>
              <p className={styles.small}>Dates, batch numbers and weights are ignored. Correct the number if it is wrong. Nothing is saved until you press the button.</p>
              {reading.packSize && <p className={styles.small}>Pack size seen: <b>{reading.packSize}</b></p>}
            </div>
            <div className={styles.foot}>
              <button type="button" className={styles.btn} onClick={() => { setProblem(""); setStep("aim"); }}>Retry</button>
              <button type="button" className={styles.royal} onClick={confirm} disabled={!validTyped}>Use this MRP</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
