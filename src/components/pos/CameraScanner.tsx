"use client";

// Phone or computer camera as a barcode scanner. Needs https (or localhost).
// Works on any phone: it asks the browser what it can do (built-in reader, zoom, torch, focus)
// and uses only what is there. It never looks at the phone model.
import { useEffect, useRef, useState } from "react";
import {
  averageBrightness, isPlausible, loadReader, needsSecondLook, type Reader, type Reading, type ReadMode,
} from "@/lib/barcode/reader";
import { perfInfo, perfNow, perfOn, perfSample } from "@/lib/perf";
import styles from "./barcode.module.css";

// A code counts again only after it has been out of view this long.
const AGAIN_AFTER_MS = 800;
// Code 39, ITF and Codabar have no check digit that proves a read, so they must be seen twice.
const SECOND_LOOK_MS = 1500;
// The thorough pass (slower, finds more) runs on every 3rd picture. The others are quick.
const DEEP_EVERY = 3;
// Pictures wider than this are shrunk before reading.
const MAX_WIDTH = 1920;
// A scene darker than this (0 to 255) for 2 seconds in a row gets the torch hint.
const DARK_BELOW = 90;

function problemText(error: any): string {
  if (error?.name === "NotAllowedError") {
    return "Camera permission is off. Allow the camera for this site in your browser settings, then try again.";
  }
  if (error?.name === "NotFoundError" || error?.name === "OverconstrainedError") return "No camera was found.";
  if (error?.name === "NotReadableError") return "The camera is being used by another app.";
  return "The camera could not be started.";
}

export default function CameraScanner({
  doneText, onScan, onClose, inline = false, startText = "Start camera", stopText = "Stop camera",
}: {
  doneText: string;
  onScan: (code: string) => void;
  onClose: () => void;
  /** Only the camera and its buttons, to sit inside another page (the phone scanner page). */
  inline?: boolean;
  startText?: string;
  stopText?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  // Remembered across stop/start, so restarting does not count the same item again.
  const seen = useRef(new Map<string, number>());

  const [running, setRunning] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState("");
  const [torch, setTorch] = useState<boolean | null>(null); // null = not supported
  const [zoom, setZoom] = useState<{ levels: number[]; index: number } | null>(null); // null = not supported
  const [dark, setDark] = useState(false);
  const [flash, setFlash] = useState(false);
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let flashTimer: ReturnType<typeof setTimeout> | undefined;
    let frameHandle: number | undefined;
    // Found after the camera opens: the picture is not on screen while an error is shown.
    let video: HTMLVideoElement | null = null;

    const start = async () => {
      setProblem("");
      const tOpen = perfNow();
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem("This browser cannot use the camera here. The camera needs a secure https address.");
        return;
      }
      // The reader loads while the camera opens, so neither waits for the other.
      const readerReady = loadReader();
      readerReady.catch(() => {});

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          // A sharper picture helps small or curved barcodes.
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        perfSample("camera: allowed and opened", tOpen);
        // After an error the picture is not on screen yet: give the page a moment to show it.
        for (let i = 0; i < 40 && !stopped && !videoRef.current; i++) await new Promise(r => setTimeout(r, 25));
        video = videoRef.current;
        if (stopped || !video) return stream.getTracks().forEach(t => t.stop());
        video.srcObject = stream;
        await video.play();
        perfSample("camera: first picture ready", tOpen);
        const tPlaying = perfNow();

        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        const capabilities: any = track.getCapabilities?.() ?? {};
        setTorch(capabilities.torch ? false : null);
        // Keep the picture sharp while the barcode moves closer or further (where the phone allows it).
        if (capabilities.focusMode?.includes?.("continuous")) {
          track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }).catch(() => {});
        }
        // Zoom helps with small barcodes (where the phone allows it): 1x, 2x, 3x.
        const z = capabilities.zoom;
        if (z && typeof z.min === "number" && typeof z.max === "number") {
          const levels = [z.min, z.min * 2, z.min * 3].filter(v => v <= z.max + 1e-6);
          setZoom(levels.length > 1 ? { levels, index: 0 } : null);
        } else {
          setZoom(null);
        }

        let reader: Reader;
        try {
          reader = await readerReady;
        } catch (err) {
          console.error("Barcode reader failed to load:", err);
          if (!stopped) setProblem("The barcode reader could not start. Reload the page and try again.");
          return;
        }
        if (stopped) return;
        perfSample("decoder: ready (time waited after the camera)", tPlaying);

        // Timing only (does nothing when timing is off)
        let previousTry = 0;
        let pictures = 0;
        let firstRead = false;
        const tStart = perfNow();

        const canvas = document.createElement("canvas");
        const lightCanvas = document.createElement("canvas");
        lightCanvas.width = 32;
        lightCanvas.height = 18;
        let lastLight = 0;
        let darkSeconds = 0;
        let isDark = false;
        let tries = 0;
        // Codes of the formats that must be seen twice, with the time of the first look
        const firstLook = new Map<string, number>();

        // How bright the scene is, once a second, from a tiny copy of the picture.
        const checkLight = () => {
          const now = performance.now();
          if (now - lastLight < 1000) return;
          lastLight = now;
          const context = lightCanvas.getContext("2d", { willReadFrequently: true });
          if (!context) return;
          context.drawImage(video!, 0, 0, 32, 18);
          const brightness = averageBrightness(context.getImageData(0, 0, 32, 18).data);
          perfInfo("scene brightness (0-255)", brightness.toFixed(0));
          darkSeconds = brightness < DARK_BELOW ? darkSeconds + 1 : 0;
          const nowDark = darkSeconds >= 2;
          if (nowDark !== isDark) {
            isDark = nowDark;
            setDark(nowDark);
          }
        };

        // The picture the reader looks at: the video itself (built-in reader), or the middle band
        // of it on a canvas (the standard reader looks at the part where a barcode is held).
        const pictureFor = (): HTMLVideoElement | HTMLCanvasElement | null => {
          if (!reader.wantsCanvas) return video!;
          const vw = video!.videoWidth;
          const vh = video!.videoHeight;
          if (!vw || !vh) return null;
          const sy = Math.round(vh * 0.2);
          const sh = Math.round(vh * 0.6);
          const scale = Math.min(1, MAX_WIDTH / vw);
          const w = Math.round(vw * scale);
          const h = Math.round(sh * scale);
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          canvas.getContext("2d", { willReadFrequently: true })?.drawImage(video!, 0, sy, vw, sh, 0, 0, w, h);
          return canvas;
        };

        const accept = (reading: Reading) => {
          if (!isPlausible(reading)) return;
          const now = Date.now();
          if (needsSecondLook(reading.format)) {
            const first = firstLook.get(reading.text);
            if (!first || now - first > SECOND_LOOK_MS) {
              firstLook.set(reading.text, now);
              return;
            }
            firstLook.delete(reading.text);
          }
          const last = seen.current.get(reading.text);
          seen.current.set(reading.text, now);
          if (last && now - last < AGAIN_AFTER_MS) return;
          if (!firstRead) {
            firstRead = true;
            perfSample("time: first picture to first barcode read (includes your aiming)", tPlaying);
          }
          const tHand = perfNow();
          onScanRef.current(reading.text);
          perfSample("scan: handed to billing", tHand);
          navigator.vibrate?.(80);
          setFlash(true);
          clearTimeout(flashTimer);
          flashTimer = setTimeout(() => setFlash(false), 400);
        };

        // Wait about as long as the last look took (at least 10 ms), then wait for a NEW picture.
        // A slow phone therefore looks less often and keeps the page and the phone link responsive.
        const next = (spent: number) => {
          if (stopped) return;
          timer = setTimeout(() => {
            if (stopped) return;
            if (typeof video!.requestVideoFrameCallback === "function") {
              frameHandle = video!.requestVideoFrameCallback(() => void look());
            } else {
              void look();
            }
          }, Math.max(10, Math.min(spent, 250)));
        };

        const look = async () => {
          if (stopped) return;
          const thisTry = perfNow();
          if (previousTry) perfSample("loop: time between tries", previousTry);
          previousTry = thisTry;
          const began = performance.now();
          try {
            if (video!.readyState >= 2) {
              checkLight();
              const mode: ReadMode = reader.kind === "standard" && ++tries % DEEP_EVERY === 0 ? "deep" : "quick";
              const picture = pictureFor();
              if (picture) {
                const tDetect = perfNow();
                const found = await reader.read(picture, mode, isDark);
                perfSample(pictures === 0 ? "decoder: first picture (loads WASM)" : `decoder: one ${mode} picture`, tDetect);
                pictures++;
                if (tStart && pictures % 5 === 0 && perfOn()) {
                  perfInfo("pictures looked at per second", ((pictures * 1000) / (performance.now() - tStart)).toFixed(1));
                  perfInfo("picture size", `${video!.videoWidth}x${video!.videoHeight}`);
                  perfInfo("barcode reader", reader.kind);
                }
                for (const reading of found) {
                  if (stopped) return;
                  accept(reading);
                }
              }
            }
          } catch (err) {
            console.error("Barcode reading failed:", err);
            setProblem("The barcode reader could not start. Reload the page and try again.");
            return;
          }
          next(performance.now() - began);
        };

        if (perfOn()) {
          perfInfo("picture size", `${video.videoWidth}x${video.videoHeight}`);
          perfInfo("barcode reader", reader.kind);
          const settings: any = track.getSettings?.() ?? {};
          if (settings.frameRate) perfInfo("camera frame rate", String(Math.round(settings.frameRate)));
          perfInfo("zoom / torch", `${capabilities.zoom ? "zoom" : "no zoom"} / ${capabilities.torch ? "torch" : "no torch"}`);
        }
        void look();
      } catch (err) {
        if (!stopped) setProblem(problemText(err));
      }
    };
    start();

    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(flashTimer);
      if (frameHandle !== undefined) video?.cancelVideoFrameCallback?.(frameHandle);
      stream?.getTracks().forEach(t => t.stop());
      if (video) video.srcObject = null;
      trackRef.current = null;
      setTorch(null);
      setZoom(null);
      setDark(false);
    };
  }, [running, attempt]);

  // Leaving the page or switching to another app turns the camera off.
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") setRunning(false);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  const toggleTorch = async () => {
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: !torch } as any] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  const changeZoom = async () => {
    if (!zoom) return;
    const index = (zoom.index + 1) % zoom.levels.length;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ zoom: zoom.levels[index] } as any] });
      setZoom({ ...zoom, index });
    } catch {
      setZoom(null);
    }
  };

  // Tap the picture to focus again (where the phone allows it).
  const refocus = async () => {
    const track = trackRef.current;
    const modes: string[] = (track?.getCapabilities?.() as any)?.focusMode ?? [];
    if (!track || !modes.includes("single-shot")) return;
    try {
      await track.applyConstraints({ advanced: [{ focusMode: "single-shot" } as any] });
    } catch {
      return;
    }
    setTimeout(() => {
      if (trackRef.current === track && modes.includes("continuous")) {
        track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }).catch(() => {});
      }
    }, 1500);
  };

  const manualForm = (
    <form
      className={inline ? undefined : styles.manual}
      onSubmit={e => {
        e.preventDefault();
        if (typed.trim()) onScan(typed.trim());
        setTyped("");
      }}
    >
      <input
        className={styles.field}
        value={typed}
        onChange={e => setTyped(e.target.value)}
        placeholder="Type barcode number and press Enter"
        aria-label="Type barcode number"
        autoComplete="off"
      />
    </form>
  );

  const body = problem ? (
    <div className={styles.problem} role="alert">
      <b>{problem}</b>
      {!inline && manualForm}
      <button type="button" className={styles.royal} onClick={() => { setRunning(true); setAttempt(n => n + 1); }}>
        Try again
      </button>
    </div>
  ) : (
    <>
      <div className={styles.view} onClick={refocus}>
        <video ref={videoRef} playsInline muted />
        {running && <div className={`${styles.frame} ${flash ? styles.frameHit : ""}`} />}
        <p className={styles.hint}>
          {!running
            ? "Camera is off"
            : dark && torch === false
            ? "It is dark. Turn the torch on."
            : "Hold the barcode inside the box, about 15–20 cm away, and keep still"}
        </p>
      </div>
      <div className={styles.controls}>
        {torch !== null && (
          <button type="button" className={styles.btn} aria-pressed={torch} onClick={toggleTorch}>
            Torch {torch ? "off" : "on"}
          </button>
        )}
        {zoom && (
          <button type="button" className={styles.btn} onClick={changeZoom} aria-label="Zoom">
            Zoom {Math.round(zoom.levels[zoom.index] / zoom.levels[0])}×
          </button>
        )}
        <button type="button" className={styles.btn} onClick={() => setRunning(v => !v)}>
          {running ? stopText : startText}
        </button>
      </div>
      {!inline && manualForm}
    </>
  );

  if (inline) return <div className={styles.inline}>{body}</div>;

  return (
    <div className={styles.sheetBack}>
      <div className={styles.sheet} role="dialog" aria-label="Scan barcode with camera">
        <div className={styles.sheetHead}>
          Scan Barcode
          <button type="button" className={styles.btn} onClick={onClose}>Close ✕</button>
        </div>

        {body}

        <div className={styles.sheetFoot}>
          <button type="button" className={styles.royal} onClick={onClose}>{doneText}</button>
        </div>
      </div>
    </div>
  );
}
