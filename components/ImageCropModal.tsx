"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useCallback, useEffect, useRef, useState } from "react";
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
type Mode = "corners" | "box";
type ScanState = "idle" | "loading" | "detecting";
type Hint = { text: string; tone: "info" | "ok" };

declare global {
  interface Window {
    cv?: any;
    jscanify?: any;
    __scan2printEngine?: Promise<void>;
  }
}

const MAX_DIMENSION = 4096;
const MAX_WARP_DIMENSION = 3200;
const DETECT_MAX_SIDE = 1000;

const OPENCV_URL = "https://docs.opencv.org/4.8.0/opencv.js";
const JSCANIFY_URL =
  "https://cdn.jsdelivr.net/gh/puffinsoft/jscanify@master/src/jscanify.min.js";

const DETECT_FAIL_HINT =
  "Auto-detect couldn't find clear edges — drag the 4 corners manually";
const DETECT_OK_HINT = "Document found — drag the corners to fine-tune";

const DEFAULT_CROP: Crop = {
  unit: "%",
  x: 5,
  y: 5,
  width: 90,
  height: 90,
};

// Order: top-left, top-right, bottom-right, bottom-left (fractions 0..1)
const DEFAULT_CORNERS: Pt[] = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];

const CORNER_LABELS = [
  "Top-left corner",
  "Top-right corner",
  "Bottom-right corner",
  "Bottom-left corner",
];

/* ------------------------------------------------------------------ */
/* Generic helpers                                                     */
/* ------------------------------------------------------------------ */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load image."));
    image.src = src;
  });
}

function resolveOutputMime(file: File): "image/png" | "image/jpeg" {
  if (file.type === "image/png") return "image/png";
  if (file.type === "image/jpeg") return "image/jpeg";
  return file.name.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: "image/png" | "image/jpeg"
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not export the edited image."));
      },
      mime,
      0.92
    );
  });
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function nextFrame(ms = 30): Promise<void> {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

/* ------------------------------------------------------------------ */
/* Lazy engine loading (OpenCV.js + jscanify) — browser only           */
/* ------------------------------------------------------------------ */

function loadScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-scan2print-src="${src}"]`
    );
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () =>
        reject(new Error(`Failed to load ${src}`))
      );
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.scan2printSrc = src;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`Failed to load ${src}`));
    };
    document.head.appendChild(script);
  });
}

function waitForCv(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error("Scanner engine timed out.")),
      45000
    );
    const done = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const cv = window.cv;
    if (!cv) {
      window.clearTimeout(timer);
      reject(new Error("Scanner engine unavailable."));
      return;
    }
    if (typeof cv.Mat === "function") {
      done();
      return;
    }
    if (typeof cv.then === "function") {
      // Some OpenCV builds expose `cv` as a thenable resolving to the module.
      cv.then((module: any) => {
        window.cv = module;
        done();
      });
      return;
    }
    cv.onRuntimeInitialized = done;
  });
}

function loadScannerEngine(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Scanner is only available in the browser."));
  }
  if (window.__scan2printEngine) return window.__scan2printEngine;

  const promise = (async () => {
    if (!window.cv || typeof window.cv.Mat !== "function") {
      if (!window.cv) await loadScript(OPENCV_URL);
      await waitForCv();
    }
    if (!window.jscanify) {
      await loadScript(JSCANIFY_URL);
    }
    if (!window.jscanify) throw new Error("Scanner library unavailable.");
  })();

  window.__scan2printEngine = promise;
  promise.catch(() => {
    // Allow a retry on the next click if loading failed.
    if (window.__scan2printEngine === promise) {
      window.__scan2printEngine = undefined;
    }
  });
  return promise;
}

/* ------------------------------------------------------------------ */
/* Auto-detection via jscanify                                         */
/* ------------------------------------------------------------------ */

function isValidQuad(p: Pt[]): boolean {
  if (p.length !== 4) return false;
  if (p.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y))) {
    return false;
  }
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const a = p[i];
    const b = p[(i + 1) % 4];
    area += a.x * b.y - b.x * a.y;
  }
  area = Math.abs(area) / 2;
  if (area < 0.08) return false;

  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = p[i];
    const b = p[(i + 1) % 4];
    const c = p[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function detectCorners(img: HTMLImageElement): Pt[] | null {
  const Scanner = window.jscanify;
  const cv = window.cv;
  if (!Scanner || !cv || typeof cv.imread !== "function") return null;

  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh) return null;

  const scale = Math.min(1, DETECT_MAX_SIDE / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);

  let mat: any = null;
  let contour: any = null;
  try {
    const scanner = new Scanner();
    mat = cv.imread(canvas);
    contour = scanner.findPaperContour(mat);
    if (!contour) return null;
    const c = scanner.getCornerPoints(contour);
    if (!c) return null;

    const pts = [
      c.topLeftCorner,
      c.topRightCorner,
      c.bottomRightCorner,
      c.bottomLeftCorner,
    ];
    if (pts.some((p) => !p)) return null;

    const norm: Pt[] = pts.map((p: Pt) => ({
      x: clamp01(p.x / w),
      y: clamp01(p.y / h),
    }));
    return isValidQuad(norm) ? norm : null;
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

/* ------------------------------------------------------------------ */
/* Perspective warp (OpenCV if loaded, pure-canvas fallback otherwise) */
/* ------------------------------------------------------------------ */

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function quadOutputSize(q: Pt[]): { w: number; h: number } {
  let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  let h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const scale = Math.min(1, MAX_WARP_DIMENSION / Math.max(w, h, 1));
  w = Math.max(1, Math.round(w * scale));
  h = Math.max(1, Math.round(h * scale));
  return { w, h };
}

// Solves for the homography mapping `dst` points to `src` points.
function computeHomography(dst: Pt[], src: Pt[]): number[] | null {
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

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (Math.abs(A[pivot][col]) < 1e-10) return null;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / A[col][col];
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }

  const h = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < n; c++) sum -= A[r][c] * h[c];
    h[r] = sum / A[r][r];
  }
  return h;
}

function canvasWarp(
  img: HTMLImageElement,
  quad: Pt[],
  outW: number,
  outH: number
): HTMLCanvasElement {
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
  if (!sctx) throw new Error("Canvas is not supported on this device.");
  sctx.drawImage(img, 0, 0);
  const src = sctx.getImageData(0, 0, sw, sh).data;

  const H = computeHomography(
    [
      { x: 0, y: 0 },
      { x: outW, y: 0 },
      { x: outW, y: outH },
      { x: 0, y: outH },
    ],
    quad
  );
  if (!H) throw new Error("The selected area is not valid. Adjust the corners.");

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext("2d");
  if (!octx) throw new Error("Canvas is not supported on this device.");
  const out = octx.createImageData(outW, outH);
  const dst = out.data;

  const [h0, h1, h2, h3, h4, h5, h6, h7] = H;
  const maxX = sw - 1;
  const maxY = sh - 1;

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const d = h6 * x + h7 * y + 1;
      let sx = (h0 * x + h1 * y + h2) / d;
      let sy = (h3 * x + h4 * y + h5) / d;
      sx = sx < 0 ? 0 : sx > maxX ? maxX : sx;
      sy = sy < 0 ? 0 : sy > maxY ? maxY : sy;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 < maxX ? x0 + 1 : x0;
      const y1 = y0 < maxY ? y0 + 1 : y0;
      const fx = sx - x0;
      const fy = sy - y0;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = (y * outW + x) * 4;

      for (let c = 0; c < 4; c++) {
        const top = src[i00 + c] * (1 - fx) + src[i10 + c] * fx;
        const bot = src[i01 + c] * (1 - fx) + src[i11 + c] * fx;
        dst[o + c] = top * (1 - fy) + bot * fy;
      }
    }
  }

  octx.putImageData(out, 0, 0);
  return outCanvas;
}

function cvWarp(
  img: HTMLImageElement,
  quad: Pt[],
  outW: number,
  outH: number
): HTMLCanvasElement | null {
  const cv = window.cv;
  if (
    !cv ||
    typeof cv.getPerspectiveTransform !== "function" ||
    typeof cv.warpPerspective !== "function" ||
    typeof cv.imread !== "function"
  ) {
    return null;
  }

  let src: any = null;
  let dst: any = null;
  let M: any = null;
  let srcTri: any = null;
  let dstTri: any = null;
  try {
    src = cv.imread(img);
    dst = new cv.Mat();
    srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
      quad[0].x, quad[0].y,
      quad[1].x, quad[1].y,
      quad[2].x, quad[2].y,
      quad[3].x, quad[3].y,
    ]);
    dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
      0, 0,
      outW, 0,
      outW, outH,
      0, outH,
    ]);
    M = cv.getPerspectiveTransform(srcTri, dstTri);
    cv.warpPerspective(
      src,
      dst,
      M,
      new cv.Size(outW, outH),
      cv.INTER_LINEAR,
      cv.BORDER_REPLICATE,
      new cv.Scalar()
    );
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    cv.imshow(canvas, dst);
    return canvas;
  } catch {
    return null;
  } finally {
    for (const m of [src, dst, M, srcTri, dstTri]) {
      try {
        m?.delete();
      } catch {
        /* ignore */
      }
    }
  }
}

async function warpQuad(
  img: HTMLImageElement,
  corners: Pt[],
  mime: "image/png" | "image/jpeg"
): Promise<Blob> {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const quad: Pt[] = corners.map((p) => ({ x: p.x * nw, y: p.y * nh }));
  const { w, h } = quadOutputSize(quad);

  const canvas = cvWarp(img, quad, w, h) ?? canvasWarp(img, quad, w, h);
  return canvasToBlob(canvas, mime);
}

/* ------------------------------------------------------------------ */
/* Existing rotate / rectangular crop helpers                          */
/* ------------------------------------------------------------------ */

async function rotateImage(
  image: HTMLImageElement,
  degrees: number,
  mime: "image/png" | "image/jpeg"
): Promise<Blob> {
  const sideways = degrees % 180 !== 0;
  const srcW = image.naturalWidth;
  const srcH = image.naturalHeight;
  const outW = sideways ? srcH : srcW;
  const outH = sideways ? srcW : srcH;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(outW, outH));

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(outW * scale));
  canvas.height = Math.max(1, Math.round(outH * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported on this device.");

  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(image, -srcW / 2, -srcH / 2);

  return canvasToBlob(canvas, mime);
}

async function cropImage(
  image: HTMLImageElement,
  crop: PixelCrop | null,
  mime: "image/png" | "image/jpeg"
): Promise<Blob> {
  const scaleX = image.naturalWidth / image.width;
  const scaleY = image.naturalHeight / image.height;

  const hasCrop = crop !== null && crop.width > 0 && crop.height > 0;
  const sx = hasCrop
    ? Math.min(Math.max(0, Math.round(crop.x * scaleX)), image.naturalWidth - 1)
    : 0;
  const sy = hasCrop
    ? Math.min(Math.max(0, Math.round(crop.y * scaleY)), image.naturalHeight - 1)
    : 0;
  const sw = hasCrop
    ? Math.max(1, Math.min(Math.round(crop.width * scaleX), image.naturalWidth - sx))
    : image.naturalWidth;
  const sh = hasCrop
    ? Math.max(1, Math.min(Math.round(crop.height * scaleY), image.naturalHeight - sy))
    : image.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported on this device.");

  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, sw, sh);
  }

  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvasToBlob(canvas, mime);
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function ImageCropModal({
  file,
  onCancel,
  onSave,
}: ImageCropModalProps) {
  const mime = resolveOutputMime(file);

  const [mode, setMode] = useState<Mode>("box");
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [crop, setCrop] = useState<Crop | undefined>(undefined);
  const [completedCrop, setCompletedCrop] = useState<PixelCrop | null>(null);
  const [corners, setCorners] = useState<Pt[]>(DEFAULT_CORNERS);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [hint, setHint] = useState<Hint | null>(null);
  const [imageReady, setImageReady] = useState<boolean>(false);
  const [rotating, setRotating] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const scanRunRef = useRef<number>(0);
  const hintTimerRef = useRef<number | null>(null);

  const scanning = scanState !== "idle";

  const showHint = useCallback((text: string, tone: Hint["tone"]) => {
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    setHint({ text, tone });
    hintTimerRef.current = window.setTimeout(() => setHint(null), 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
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
      setImageReady(false);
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
        setImageReady(false);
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

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (mode === "box") {
      const { width, height } = e.currentTarget;
      setCrop(DEFAULT_CROP);
      setCompletedCrop({
        unit: "px",
        x: width * 0.05,
        y: height * 0.05,
        width: width * 0.9,
        height: height * 0.9,
      });
    }
    setImageReady(true);
  };

  const cancelScan = () => {
    scanRunRef.current += 1;
    setScanState("idle");
  };

  const handleRotate = () => {
    if (rotating || saving || scanning) return;
    setError(null);
    setHint(null);
    setCrop(undefined);
    setCompletedCrop(null);
    setCorners(DEFAULT_CORNERS);
    setRotation((prev) => (prev + 90) % 360);
  };

  const handleResetCrop = () => {
    const img = imgRef.current;
    if (!img) return;
    setCrop(DEFAULT_CROP);
    setCompletedCrop({
      unit: "px",
      x: img.width * 0.05,
      y: img.height * 0.05,
      width: img.width * 0.9,
      height: img.height * 0.9,
    });
  };

  const handleResetCorners = () => {
    setCorners(DEFAULT_CORNERS);
    setHint(null);
  };

  const switchMode = (next: Mode) => {
    if (next === mode || saving || rotating) return;
    cancelScan();
    setError(null);
    setHint(null);
    setImageReady(false);
    setMode(next);
  };

  const runAutoScan = async () => {
    if (saving || rotating || scanning || !displayUrl) return;

    const runId = ++scanRunRef.current;
    const stale = () => scanRunRef.current !== runId;
    const fail = () => {
      setCorners(DEFAULT_CORNERS);
      showHint(DETECT_FAIL_HINT, "info");
      setScanState("idle");
    };

    setError(null);
    if (mode !== "corners") {
      setImageReady(false);
      setMode("corners");
    }
    setScanState("loading");

    try {
      await loadScannerEngine();
    } catch {
      if (stale()) return;
      fail();
      return;
    }
    if (stale()) return;

    setScanState("detecting");
    await nextFrame();
    if (stale()) return;

    try {
      const img = await loadImage(displayUrl);
      if (stale()) return;
      const detected = detectCorners(img);
      if (stale()) return;
      if (detected) {
        setCorners(detected);
        showHint(DETECT_OK_HINT, "ok");
        setScanState("idle");
      } else {
        fail();
      }
    } catch {
      if (stale()) return;
      fail();
    }
  };

  /* ---- Corner dragging ---- */

  const moveCorner = (index: number, clientX: number, clientY: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = clamp01((clientX - rect.left) / rect.width);
    const y = clamp01((clientY - rect.top) / rect.height);
    setCorners((prev) => prev.map((p, i) => (i === index ? { x, y } : p)));
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    index: number
  ) => {
    if (scanning || saving) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragIndex(index);
    moveCorner(index, e.clientX, e.clientY);
  };

  const handlePointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
    index: number
  ) => {
    if (dragIndex !== index) return;
    moveCorner(index, e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragIndex(null);
  };

  /* ---- Save ---- */

  const handleSave = async () => {
    const img = imgRef.current;
    if (!img || !imageReady || saving || scanning) return;
    setSaving(true);
    setError(null);
    try {
      let blob: Blob;
      if (mode === "corners") {
        await nextFrame(); // let the spinner paint before heavy pixel work
        blob = await warpQuad(img, corners, mime);
      } else {
        blob = await cropImage(img, completedCrop, mime);
      }
      const edited = new File([blob], file.name, {
        type: mime,
        lastModified: Date.now(),
      });
      onSave(edited);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setSaving(false);
    }
  };

  const busy = saving || rotating || scanning;
  const polygonPoints = corners
    .map((p) => `${(p.x * 100).toFixed(3)},${(p.y * 100).toFixed(3)}`)
    .join(" ");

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
          onClick={handleSave}
          disabled={busy || !imageReady}
          className="flex h-10 items-center gap-1.5 rounded-full bg-emerald-500 px-4 text-sm font-semibold text-white active:bg-emerald-600 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          Done
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-auto bg-neutral-900 p-5">
        {displayUrl ? (
          mode === "box" ? (
            <ReactCrop
              crop={crop}
              onChange={(pixelCrop) => setCrop(pixelCrop)}
              onComplete={(pixelCrop) => setCompletedCrop(pixelCrop)}
              keepSelection
              ruleOfThirds
              minWidth={30}
              minHeight={30}
              disabled={busy}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={`box-${displayUrl}`}
                ref={imgRef}
                src={displayUrl}
                alt="Crop preview"
                onLoad={handleImageLoad}
                style={{
                  display: "block",
                  maxWidth: "100%",
                  maxHeight: "calc(100vh - 340px)",
                  objectFit: "contain",
                }}
              />
            </ReactCrop>
          ) : (
            <div
              ref={wrapRef}
              className="relative inline-block select-none"
              style={{ maxWidth: "100%", touchAction: "none" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={`corners-${displayUrl}`}
                ref={imgRef}
                src={displayUrl}
                alt="Document preview"
                onLoad={handleImageLoad}
                draggable={false}
                style={{
                  display: "block",
                  maxWidth: "100%",
                  maxHeight: "calc(100vh - 340px)",
                  objectFit: "contain",
                }}
              />

              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <polygon
                  points={polygonPoints}
                  fill="rgba(52, 211, 153, 0.15)"
                  stroke="#34d399"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  style={{ filter: "drop-shadow(0 0 4px rgba(52,211,153,0.9))" }}
                />
              </svg>

              {imageReady &&
                corners.map((p, i) => (
                  <div
                    key={i}
                    role="slider"
                    aria-label={CORNER_LABELS[i]}
                    aria-valuetext={`${Math.round(p.x * 100)}%, ${Math.round(
                      p.y * 100
                    )}%`}
                    tabIndex={0}
                    onPointerDown={(e) => handlePointerDown(e, i)}
                    onPointerMove={(e) => handlePointerMove(e, i)}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    className="absolute flex h-11 w-11 cursor-grab items-center justify-center active:cursor-grabbing"
                    style={{
                      left: `${p.x * 100}%`,
                      top: `${p.y * 100}%`,
                      transform: "translate(-50%, -50%)",
                      touchAction: "none",
                    }}
                  >
                    <span
                      className={`block rounded-full border-2 border-white bg-emerald-500 shadow-lg shadow-emerald-500/50 transition-transform ${
                        dragIndex === i ? "h-7 w-7 scale-110" : "h-5 w-5"
                      }`}
                    />
                  </div>
                ))}
            </div>
          )
        ) : (
          <div className="flex h-full items-center justify-center text-white/70">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        )}

        {(rotating || scanning) && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/50">
            <Loader2 className="h-7 w-7 animate-spin text-white" />
            {scanState === "loading" && (
              <p className="text-sm font-medium text-white">
                Loading smart scanner…
              </p>
            )}
            {scanState === "detecting" && (
              <p className="text-sm font-medium text-white">
                Detecting document edges…
              </p>
            )}
          </div>
        )}

        {hint && (
          <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-4">
            <p
              role="status"
              className={`max-w-sm rounded-full px-4 py-2 text-center text-xs font-medium text-white shadow-lg backdrop-blur ${
                hint.tone === "ok" ? "bg-emerald-600/90" : "bg-slate-800/90"
              }`}
            >
              {hint.text}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-3 bg-neutral-950 px-4 pb-6 pt-4 text-white">
        {error && (
          <p className="rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        )}

        <div
          className="grid grid-cols-2 rounded-xl bg-white/10 p-1"
          role="group"
          aria-label="Edit mode"
        >
          <button
            type="button"
            onClick={() => switchMode("corners")}
            disabled={saving || rotating}
            aria-pressed={mode === "corners"}
            className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition disabled:opacity-50 ${
              mode === "corners"
                ? "bg-emerald-500 text-white shadow-sm"
                : "text-white/70 active:bg-white/10"
            }`}
          >
            <ScanLine className="h-4 w-4" />
            4-Corner Scan
          </button>
          <button
            type="button"
            onClick={() => switchMode("box")}
            disabled={saving || rotating}
            aria-pressed={mode === "box"}
            className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition disabled:opacity-50 ${
              mode === "box"
                ? "bg-emerald-500 text-white shadow-sm"
                : "text-white/70 active:bg-white/10"
            }`}
          >
            <CropIcon className="h-4 w-4" />
            Box Crop
          </button>
        </div>

        <p className="text-center text-xs text-white/60">
          {mode === "corners"
            ? "Drag each of the 4 corner dots onto the corners of your document."
            : "Drag the corners or edges of the box to crop. Drag inside the box to move it."}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleRotate}
            disabled={busy || !sourceImage}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-semibold active:bg-white/20 disabled:opacity-50"
          >
            <RotateCw className="h-4 w-4" />
            Rotate 90°
          </button>
          <button
            type="button"
            onClick={mode === "corners" ? handleResetCorners : handleResetCrop}
            disabled={busy || !imageReady}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-semibold active:bg-white/20 disabled:opacity-50"
          >
            <Undo2 className="h-4 w-4" />
            {mode === "corners" ? "Reset Corners" : "Reset Crop"}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void runAutoScan()}
          disabled={busy || !displayUrl}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-500/10 text-sm font-semibold text-emerald-300
