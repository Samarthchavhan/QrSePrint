"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useRef, useState } from "react";
import ReactCrop from "react-image-crop";
import type { Crop, PixelCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import {
  Check,
  Crop as CropIcon,
  Loader2,
  RotateCw,
  ScanLine,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";

type ImageCropModalProps = {
  file: File;
  onCancel: () => void;
  onSave: (editedFile: File) => void;
};

type Pt = { x: number; y: number };
type Mime = "image/png" | "image/jpeg";
type Mode = "corners" | "box";
type Scan = "idle" | "loading" | "detecting";

const OPENCV_URL = "https://docs.opencv.org/4.8.0/opencv.js";
const JSCANIFY_URL =
  "https://cdn.jsdelivr.net/gh/puffinsoft/jscanify@master/src/jscanify.min.js";
const MAX_DIM = 4096;
const MANUAL_HINT = "Drag the 4 corners to adjust manually";

const DEFAULT_CROP: Crop = { unit: "%", x: 5, y: 5, width: 90, height: 90 };
const DEFAULT_CORNERS: Pt[] = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];
const CORNER_NAMES = ["Top-left", "Top-right", "Bottom-right", "Bottom-left"];

/* ---------------------------- helpers ---------------------------- */

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const pause = (ms: number): Promise<void> =>
  new Promise<void>((r) => window.setTimeout(r, ms));

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image."));
    img.src = src;
  });
}

function mimeOf(file: File): Mime {
  if (file.type === "image/png") return "image/png";
  if (file.type === "image/jpeg") return "image/jpeg";
  return file.name.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
}

function toBlob(canvas: HTMLCanvasElement, mime: Mime): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not export image."))),
      mime,
      0.92
    );
  });
}

function newCanvas(w: number, h: number, mime: Mime) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported on this device.");
  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return { canvas, ctx };
}

/* ---------------- lazy engine loading (browser only) ---------------- */

function loadScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      reject(new Error("Failed to load " + src));
    };
    document.head.appendChild(s);
  });
}

function waitForCv(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const w = window as any;
    const timer = window.setTimeout(
      () => reject(new Error("Scanner timed out.")),
      45000
    );
    const done = () => {
      window.clearTimeout(timer);
      resolve();
    };
    if (!w.cv) {
      window.clearTimeout(timer);
      reject(new Error("Scanner unavailable."));
    } else if (typeof w.cv.Mat === "function") {
      done();
    } else if (typeof w.cv.then === "function") {
      w.cv.then((m: any) => {
        w.cv = m;
        done();
      });
    } else {
      w.cv.onRuntimeInitialized = done;
    }
  });
}

function loadEngine(): Promise<void> {
  const w = window as any;
  if (w.__scan2printEngine) return w.__scan2printEngine as Promise<void>;
  const p: Promise<void> = (async () => {
    if (!w.cv) await loadScript(OPENCV_URL);
    await waitForCv();
    if (!w.jscanify) await loadScript(JSCANIFY_URL);
    if (!w.jscanify) throw new Error("Scanner library unavailable.");
  })();
  w.__scan2printEngine = p;
  p.catch(() => {
    w.__scan2printEngine = undefined;
  });
  return p;
}

/* ---------------------------- detection ---------------------------- */

function validQuad(p: Pt[]): boolean {
  if (p.length !== 4) return false;
  if (p.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y))) return false;
  let area = 0;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = p[i];
    const b = p[(i + 1) % 4];
    const c = p[(i + 2) % 4];
    area += a.x * b.y - b.x * a.y;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return Math.abs(area) / 2 > 0.08;
}

function detectCorners(img: HTMLImageElement): Pt[] | null {
  const w = window as any;
  if (!w.jscanify || !w.cv || typeof w.cv.imread !== "function") return null;
  const scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
  const cw = Math.max(1, Math.round(img.naturalWidth * scale));
  const ch = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, cw, ch);

  let mat: any = null;
  let contour: any = null;
  try {
    const scanner = new w.jscanify();
    mat = w.cv.imread(canvas);
    contour = scanner.findPaperContour(mat);
    if (!contour) return null;
    const c = scanner.getCornerPoints(contour);
    if (!c) return null;
    const raw = [c.topLeftCorner, c.topRightCorner, c.bottomRightCorner, c.bottomLeftCorner];
    if (raw.some((p: Pt | undefined) => !p)) return null;
    const norm = raw.map((p: Pt) => ({ x: clamp01(p.x / cw), y: clamp01(p.y / ch) }));
    return validQuad(norm) ? norm : null;
  } catch {
    return null;
  } finally {
    try {
      mat?.delete();
    } catch {
      /* ignore */
    }
    try {
      contour?.delete?.();
    } catch {
      /* ignore */
    }
  }
}

/* ------------------- canvas perspective warp ------------------- */

// Solves the homography that maps output rectangle points to source quad points.
function homography(dst: Pt[], src: Pt[]): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = dst[i];
    const { x, y } = src[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }
  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    }
    if (Math.abs(A[piv][col]) < 1e-10) return null;
    [A[col], A[piv]] = [A[piv], A[col]];
    [b[col], b[piv]] = [b[piv], b[col]];
    for (let r = col + 1; r < 8; r++) {
      const f = A[r][col] / A[col][col];
      for (let c = col; c < 8; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  const h = new Array<number>(8).fill(0);
  for (let r = 7; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < 8; c++) sum -= A[r][c] * h[c];
    h[r] = sum / A[r][r];
  }
  return h;
}

async function warpQuad(img: HTMLImageElement, corners: Pt[], mime: Mime): Promise<Blob> {
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const q = corners.map((p) => ({ x: p.x * sw, y: p.y * sh }));
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  let ow = Math.max(d(q[0], q[1]), d(q[3], q[2]));
  let oh = Math.max(d(q[0], q[3]), d(q[1], q[2]));
  const k = Math.min(1, 3200 / Math.max(ow, oh, 1));
  ow = Math.max(1, Math.round(ow * k));
  oh = Math.max(1, Math.round(oh * k));

  const H = homography(
    [{ x: 0, y: 0 }, { x: ow, y: 0 }, { x: ow, y: oh }, { x: 0, y: oh }],
    q
  );
  if (!H) throw new Error("Selected area is not valid. Adjust the corners.");

  const srcCtx = newCanvas(sw, sh, "image/png").ctx;
  srcCtx.drawImage(img, 0, 0);
  const src = srcCtx.getImageData(0, 0, sw, sh).data;

  const { canvas, ctx } = newCanvas(ow, oh, mime);
  const out = ctx.createImageData(ow, oh);
  const px = out.data;
  const mx = sw - 1;
  const my = sh - 1;

  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const den = H[6] * x + H[7] * y + 1;
      const fxs = Math.min(mx, Math.max(0, (H[0] * x + H[1] * y + H[2]) / den));
      const fys = Math.min(my, Math.max(0, (H[3] * x + H[4] * y + H[5]) / den));
      const x0 = Math.floor(fxs);
      const y0 = Math.floor(fys);
      const x1 = Math.min(mx, x0 + 1);
      const y1 = Math.min(my, y0 + 1);
      const fx = fxs - x0;
      const fy = fys - y0;
      const o = (y * ow + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = src[(y0 * sw + x0) * 4 + c] * (1 - fx) + src[(y0 * sw + x1) * 4 + c] * fx;
        const bot = src[(y1 * sw + x0) * 4 + c] * (1 - fx) + src[(y1 * sw + x1) * 4 + c] * fx;
        px[o + c] = top * (1 - fy) + bot * fy;
      }
    }
  }
  ctx.putImageData(out, 0, 0);
  return toBlob(canvas, mime);
}

/* ------------------- rotate / box crop helpers ------------------- */

async function rotateImage(img: HTMLImageElement, deg: number, mime: Mime): Promise<Blob> {
  const side = deg % 180 !== 0;
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const ow = side ? sh : sw;
  const oh = side ? sw : sh;
  const k = Math.min(1, MAX_DIM / Math.max(ow, oh));
  const { canvas, ctx } = newCanvas(ow * k, oh * k, mime);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.scale(k, k);
  ctx.drawImage(img, -sw / 2, -sh / 2);
  return toBlob(canvas, mime);
}

async function cropImage(img: HTMLImageElement, crop: PixelCrop | null, mime: Mime): Promise<Blob> {
  const kx = img.naturalWidth / img.width;
  const ky = img.naturalHeight / img.height;
  const has = crop !== null && crop.width > 0 && crop.height > 0;
  const sx = has ? Math.min(Math.max(0, Math.round(crop.x * kx)), img.naturalWidth - 1) : 0;
  const sy = has ? Math.min(Math.max(0, Math.round(crop.y * ky)), img.naturalHeight - 1) : 0;
  const sw = has ? Math.max(1, Math.min(Math.round(crop.width * kx), img.naturalWidth - sx)) : img.naturalWidth;
  const sh = has ? Math.max(1, Math.min(Math.round(crop.height * ky), img.naturalHeight - sy)) : img.naturalHeight;
  const { canvas, ctx } = newCanvas(sw, sh, mime);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return toBlob(canvas, mime);
}

/* ---------------------------- component ---------------------------- */

export default function ImageCropModal({ file, onCancel, onSave }: ImageCropModalProps) {
  const mime = mimeOf(file);

  const [mode, setMode] = useState<Mode>("box");
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [crop, setCrop] = useState<Crop | undefined>(undefined);
  const [doneCrop, setDoneCrop] = useState<PixelCrop | null>(null);
  const [corners, setCorners] = useState<Pt[]>(DEFAULT_CORNERS);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [scan, setScan] = useState<Scan>("idle");
  const [hint, setHint] = useState<string | null>(null);
  const [ready, setReady] = useState<boolean>(false);
  const [rotating, setRotating] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const runRef = useRef<number>(0);
  const hintTimer = useRef<number | null>(null);

  const scanning = scan !== "idle";
  const busy = saving || rotating || scanning;

  const showHint = (text: string) => {
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
    setHint(text);
    hintTimer.current = window.setTimeout(() => setHint(null), 4500);
  };

  useEffect(() => {
    return () => {
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
    };
  }, []);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    let cancelled = false;
    setOriginalUrl(url);
    setSourceImage(null);
    setDisplayUrl(null);
    setRotation(0);
    setCorners(DEFAULT_CORNERS);
    setError(null);
    loadImage(url)
      .then((img) => {
        if (!cancelled) setSourceImage(img);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this image.");
      });
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!sourceImage || !originalUrl) return;
    if (rotation === 0) {
      setReady(false);
      setDisplayUrl(originalUrl);
      return;
    }
    let cancelled = false;
    let created: string | null = null;
    setRotating(true);
    rotateImage(sourceImage, rotation, mime)
      .then((blob) => {
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setReady(false);
        setDisplayUrl(created);
        setRotating(false);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Could not rotate the image.");
        setRotating(false);
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [sourceImage, originalUrl, rotation, mime]);

  const resetBox = (w: number, h: number) => {
    setCrop(DEFAULT_CROP);
    setDoneCrop({ unit: "px", x: w * 0.05, y: h * 0.05, width: w * 0.9, height: h * 0.9 });
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (mode === "box") resetBox(e.currentTarget.width, e.currentTarget.height);
    setReady(true);
  };

  const switchMode = (next: Mode) => {
    if (next === mode || saving || rotating) return;
    runRef.current += 1;
    setScan("idle");
    setError(null);
    setHint(null);
    setReady(false);
    setMode(next);
  };

  const handleRotate = () => {
    if (busy) return;
    setError(null);
    setHint(null);
    setCrop(undefined);
    setDoneCrop(null);
    setCorners(DEFAULT_CORNERS);
    setRotation((r) => (r + 90) % 360);
  };

  const handleReset = () => {
    if (mode === "corners") {
      setCorners(DEFAULT_CORNERS);
      setHint(null);
    } else if (imgRef.current) {
      resetBox(imgRef.current.width, imgRef.current.height);
    }
  };

  const runAutoDetect = async () => {
    if (busy || !displayUrl) return;
    const id = ++runRef.current;
    const stale = () => runRef.current !== id;
    const manual = () => {
      setCorners(DEFAULT_CORNERS);
      showHint(MANUAL_HINT);
      setScan("idle");
    };

    setError(null);
    if (mode !== "corners") {
      setReady(false);
      setMode("corners");
    }
    setScan("loading");
    try {
      await loadEngine();
      if (stale()) return;
      setScan("detecting");
      await pause(30);
      const img = await loadImage(displayUrl);
      if (stale()) return;
      const found = detectCorners(img);
      if (stale()) return;
      if (found) {
        setCorners(found);
        showHint("Document found. Drag corners to fine-tune");
        setScan("idle");
      } else {
        manual();
      }
    } catch {
      if (!stale()) manual();
    }
  };

  /* ---- corner dragging ---- */

  const moveCorner = (i: number, cx: number, cy: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const p = { x: clamp01((cx - r.left) / r.width), y: clamp01((cy - r.top) / r.height) };
    setCorners((prev) => prev.map((c, idx) => (idx === i ? p : c)));
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>, i: number) => {
    if (busy) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragIdx(i);
    moveCorner(i, e.clientX, e.clientY);
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>, i: number) => {
    if (dragIdx === i) moveCorner(i, e.clientX, e.clientY);
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragIdx(null);
  };

  /* ---- save ---- */

  const handleSave = async () => {
    const img = imgRef.current;
    if (!img || !ready || busy) return;
    setSaving(true);
    setError(null);
    try {
      let blob: Blob;
      if (mode === "corners") {
        await pause(30);
        blob = await warpQuad(img, corners, mime);
      } else {
        blob = await cropImage(img, doneCrop, mime);
      }
      onSave(new File([blob], file.name, { type: mime, lastModified: Date.now() }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setSaving(false);
    }
  };

  const imgStyle: React.CSSProperties = {
    display: "block",
    maxWidth: "100%",
    maxHeight: "calc(100vh - 340px)",
    objectFit: "contain",
  };
  const polygon = corners.map((p) => `${p.x * 100},${p.y * 100}`).join(" ");
  const toggleCls = (on: boolean) =>
    `flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition disabled:opacity-50 ${
      on ? "bg-emerald-500 text-white shadow-sm" : "text-white/70 active:bg-white/10"
    }`;
  const secondaryCls =
    "flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-semibold active:bg-white/20 disabled:opacity-50";

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust image"
    >
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 active:bg-white/20 disabled:opacity-50"
          aria-label="Cancel"
        >
          <X className="h-5 w-5" />
        </button>
        <p className="text-sm font-semibold">
          {mode === "corners" ? "Scan / Straighten" : "Adjust / Crop"}
        </p>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={busy || !ready}
          className="flex h-10 items-center gap-1.5 rounded-full bg-emerald-500 px-4 text-sm font-semibold text-white active:bg-emerald-600 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          Done
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-auto bg-neutral-900 p-5">
        {displayUrl && mode === "box" && (
          <ReactCrop
            crop={crop}
            onChange={(c) => setCrop(c)}
            onComplete={(c) => setDoneCrop(c)}
            keepSelection
            ruleOfThirds
            minWidth={30}
            minHeight={30}
            disabled={busy}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={"box-" + displayUrl}
              ref={imgRef}
              src={displayUrl}
              alt="Crop preview"
              onLoad={handleImageLoad}
              style={imgStyle}
            />
          </ReactCrop>
        )}

        {displayUrl && mode === "corners" && (
          <div
            ref={wrapRef}
            className="relative inline-block select-none"
            style={{ maxWidth: "100%", touchAction: "none" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={"corners-" + displayUrl}
              ref={imgRef}
              src={displayUrl}
              alt="Document preview"
              onLoad={handleImageLoad}
              draggable={false}
              style={imgStyle}
            />
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polygon
                points={polygon}
                fill="rgba(52, 211, 153, 0.15)"
                stroke="#34d399"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                style={{ filter: "drop-shadow(0 0 4px rgba(52,211,153,0.9))" }}
              />
            </svg>
            {ready &&
              corners.map((p, i) => (
                <div
                  key={i}
                  role="slider"
                  aria-label={CORNER_NAMES[i] + " corner"}
                  aria-valuetext={`${Math.round(p.x * 100)}%, ${Math.round(p.y * 100)}%`}
                  tabIndex={0}
                  onPointerDown={(e) => onDown(e, i)}
                  onPointerMove={(e) => onMove(e, i)}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  className="absolute flex h-11 w-11 cursor-grab items-center justify-center active:cursor-grabbing"
                  style={{
                    left: `${p.x * 100}%`,
                    top: `${p.y * 100}%`,
                    transform: "translate(-50%, -50%)",
                    touchAction: "none",
                  }}
                >
                  <span
                    className={`block rounded-full border-2 border-white bg-emerald-500 shadow-lg shadow-emerald-500/50 ${
                      dragIdx === i ? "h-7 w-7" : "h-5 w-5"
                    }`}
                  />
                </div>
              ))}
          </div>
        )}

        {!displayUrl && (
          <div className="flex h-full items-center justify-center text-white/70">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        )}

        {(rotating || scanning) && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/50">
            <Loader2 className="h-7 w-7 animate-spin text-white" />
            {scan === "loading" && (
              <p className="text-sm font-medium text-white">Loading smart scanner…</p>
            )}
            {scan === "detecting" && (
              <p className="text-sm font-medium text-white">Detecting document edges…</p>
            )}
          </div>
        )}

        {hint && (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-4">
            <p
              role="status"
              className="max-w-sm rounded-full bg-slate-800/90 px-4 py-2 text-center text-xs font-medium text-white shadow-lg"
            >
              {hint}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-3 bg-neutral-950 px-4 pb-6 pt-4 text-white">
        {error && (
          <p className="rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-200">{error}</p>
        )}

        <div className="grid grid-cols-2 rounded-xl bg-white/10 p-1" role="group" aria-label="Edit mode">
          <button
            type="button"
            onClick={() => switchMode("corners")}
            disabled={saving || rotating}
            aria-pressed={mode === "corners"}
            className={toggleCls(mode === "corners")}
          >
            <ScanLine className="h-4 w-4" />
            4-Corner Scan
          </button>
          <button
            type="button"
            onClick={() => switchMode("box")}
            disabled={saving || rotating}
            aria-pressed={mode === "box"}
            className={toggleCls(mode === "box")}
          >
            <CropIcon className="h-4 w-4" />
            Box Crop
          </button>
        </div>

        <p className="text-center text-xs text-white/60">
          {mode === "corners"
            ? "Drag each of the 4 dots onto the corners of your document."
            : "Drag the corners or edges of the box to crop. Drag inside the box to move it."}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={handleRotate} disabled={busy || !sourceImage} className={secondaryCls}>
            <RotateCw className="h-4 w-4" />
            Rotate 90°
          </button>
          <button type="button" onClick={handleReset} disabled={busy || !ready} className={secondaryCls}>
            <Undo2 className="h-4 w-4" />
            {mode === "corners" ? "Reset Corners" : "Reset Crop"}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void runAutoDetect()}
          disabled={busy || !displayUrl}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-500/10 text-sm font-semibold text-emerald-300 active:bg-emerald-500/20 disabled:opacity-50"
        >
          {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          Auto-Detect Corners
        </button>

        {mode === "corners" && (
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={busy || !ready}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-base font-bold text-white active:bg-emerald-600 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
            Straighten &amp; Apply
          </button>
        )}
      </div>
    </div>
  );
}
