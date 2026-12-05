"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Inbox,
  Loader2,
  Lock,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { supabase, PRINT_FILES_BUCKET } from "@/lib/supabase";
import type { PrintOrder, PrintOrderFile } from "@/lib/supabase";

const SHOP_PIN: string = process.env.NEXT_PUBLIC_SHOP_PIN || "Sai@1234";
const UNLOCK_KEY = "qrseprint_shop_unlocked";

type ShopFile = PrintOrderFile & {
  copies?: number;
  color?: string;
  sides?: string;
};

type FileKind = {
  isPdf: boolean;
  isImage: boolean;
  mime: string;
};

type LiveStatus = "connecting" | "live" | "offline";

type Notice = {
  kind: "error" | "success";
  text: string;
};

type AdjustTarget = {
  orderId: string;
  file: ShopFile;
};

type AuthState = "checking" | "locked" | "unlocked";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function getFiles(order: PrintOrder): ShopFile[] {
  return Array.isArray(order.files) ? (order.files as ShopFile[]) : [];
}

function resolveKind(file: ShopFile): FileKind {
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();

  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return { isPdf: true, isImage: false, mime: "application/pdf" };
  }
  if (type === "image/png" || name.endsWith(".png")) {
    return { isPdf: false, isImage: true, mime: "image/png" };
  }
  if (
    type === "image/jpeg" ||
    type === "image/jpg" ||
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg")
  ) {
    return { isPdf: false, isImage: true, mime: "image/jpeg" };
  }
  if (type.startsWith("image/")) {
    return { isPdf: false, isImage: true, mime: type };
  }
  return {
    isPdf: false,
    isImage: false,
    mime: type || "application/octet-stream",
  };
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function sortNewestFirst(list: PrintOrder[]): PrintOrder[] {
  return [...list].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load the image."));
    img.src = src;
  });
}

async function fetchBlob(url: string, mime: string): Promise<Blob> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Could not download the file (error ${res.status}).`);
  }
  const blob = await res.blob();
  return new Blob([blob], { type: mime });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Writes a minimal, margin-free page into an already-opened popup window,
 * waits for the image to load, then opens the print dialog.
 */
function printImageInWindow(
  win: Window,
  imageUrl: string,
  title: string
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    try {
      const doc = win.document;
      doc.open();
      doc.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
@page { margin: 0; }
html { margin: 0; padding: 0; background: #ffffff; }
body {
  margin: 0;
  padding: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100vh;
  background: #ffffff;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
img { max-width: 100%; max-height: 100vh; object-fit: contain; display: block; }
</style>
</head>
<body></body>
</html>`);
      doc.close();

      const img = doc.createElement("img");
      img.alt = "";
      img.onload = () => {
        try {
          win.focus();
          win.print();
          resolve();
        } catch (e) {
          reject(
            e instanceof Error ? e : new Error("Could not open the print dialog.")
          );
        }
      };
      img.onerror = () => reject(new Error("Could not load the image to print."));
      img.src = imageUrl;
      doc.body.appendChild(img);
    } catch (e) {
      reject(
        e instanceof Error ? e : new Error("Could not prepare the print window.")
      );
    }
  });
}

async function rotateImageBlob(
  blob: Blob,
  degrees: number,
  mime: string
): Promise<Blob> {
  const normalized = ((degrees % 360) + 360) % 360;
  if (normalized === 0) return blob;

  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const sideways = normalized % 180 !== 0;

    const canvas = document.createElement("canvas");
    canvas.width = sideways ? h : w;
    canvas.height = sideways ? w : h;

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported in this browser.");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((normalized * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2);

    const outMime = mime === "image/png" ? "image/png" : "image/jpeg";
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error("Could not rotate this image."));
        },
        outMime,
        0.95
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ------------------------------------------------------------------ */
/* Audio                                                               */
/* ------------------------------------------------------------------ */

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */

function Badge({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "dark" | "gray" | "color" | "blue";
}) {
  const styles: Record<typeof tone, string> = {
    dark: "bg-slate-900 text-white",
    gray: "bg-slate-100 text-slate-700",
    color: "bg-fuchsia-100 text-fuchsia-700",
    blue: "bg-sky-100 text-sky-700",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Password lock screen                                                */
/* ------------------------------------------------------------------ */

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (password === SHOP_PIN) {
      setError(null);
      onUnlock();
    } else {
      setError("Wrong password. Please try again.");
      setPassword("");
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-xl ring-1 ring-slate-200"
      >
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold leading-tight text-slate-900">
            Krishna Telecom — Shop Access
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            QRsePrint · Enter the shop password to continue
          </p>
        </div>

        <label
          htmlFor="shop-password"
          className="mt-6 block text-sm font-medium text-slate-700"
        >
          Password
        </label>
        <div className="relative mt-1.5">
          <input
            id="shop-password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(null);
            }}
            autoComplete="current-password"
            autoFocus
            placeholder="Enter password"
            className="h-12 w-full rounded-2xl border border-slate-200 bg-white pl-4 pr-12 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? (
              <EyeOff className="h-5 w-5" />
            ) : (
              <Eye className="h-5 w-5" />
            )}
          </button>
        </div>

        {error && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={password.length === 0}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 text-base font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
        >
          <Lock className="h-5 w-5" />
          Unlock Dashboard
        </button>
      </form>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Adjust / Rotate preview modal                                       */
/* ------------------------------------------------------------------ */

function AdjustModal({
  file,
  onClose,
}: {
  file: ShopFile;
  onClose: () => void;
}) {
  const kind = resolveKind(file);
  const [source, setSource] = useState<Blob | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [rotated, setRotated] = useState<{ blob: Blob; url: string } | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchBlob(file.url, kind.mime)
      .then((blob) => {
        if (!cancelled) setSource(blob);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Could not load the image.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [file.url, kind.mime]);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    setLoading(true);
    rotateImageBlob(source, rotation, kind.mime)
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        const old = urlRef.current;
        urlRef.current = url;
        setRotated({ blob, url });
        setLoading(false);
        if (old) URL.revokeObjectURL(old);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Could not rotate the image.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [source, rotation, kind.mime]);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rotate = (delta: number) => {
    setInfo(null);
    setError(null);
    setRotation((prev) => (((prev + delta) % 360) + 360) % 360);
  };

  const handleDownloadRotated = () => {
    if (!rotated) return;
    setError(null);
    try {
      triggerDownload(rotated.blob, file.name);
      setInfo("Downloaded. Open it in Windows Photos and print from there.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not download this image.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust and rotate image"
    >
      <div className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">Adjust / Rotate</p>
            <p className="truncate text-xs text-slate-500">{file.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-200 p-4">
          <div
            className="relative overflow-hidden bg-white shadow-lg"
            style={{
              aspectRatio: "210 / 297",
              height: "58vh",
              maxWidth: "100%",
            }}
          >
            {rotated ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={rotated.url}
                alt={file.name}
                className="h-full w-full object-contain"
              />
            ) : null}
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3 px-5 py-4">
          {error && (
            <p className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}
          {info && (
            <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{info}</span>
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => rotate(-90)}
              disabled={!source || loading}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-800 hover:bg-slate-200 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              Rotate 90° Left
            </button>
            <button
              type="button"
              onClick={() => rotate(90)}
              disabled={!source || loading}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-100 text-sm font-semibold text-slate-800 hover:bg-slate-200 disabled:opacity-50"
            >
              <RotateCw className="h-4 w-4" />
              Rotate 90° Right
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadRotated}
            disabled={!rotated || loading}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Download className="h-5 w-5" />
            Download Rotated to Print
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Order card                                                          */
/* ------------------------------------------------------------------ */

function OrderCard({
  order,
  fresh,
  busyKey,
  deleting,
  onOpen,
  onPrintNow,
  onDownload,
  onAdjust,
  onDone,
}: {
  order: PrintOrder;
  fresh: boolean;
  busyKey: string | null;
  deleting: boolean;
  onOpen: (file: ShopFile) => void;
  onPrintNow: (order: PrintOrder, file: ShopFile, index: number) => void;
  onDownload: (order: PrintOrder, file: ShopFile, index: number) => void;
  onAdjust: (order: PrintOrder, file: ShopFile) => void;
  onDone: (order: PrintOrder) => void;
}) {
  const files = getFiles(order);

  return (
    <article
      className={`rounded-3xl bg-white p-5 shadow-sm ring-1 transition ${
        fresh ? "ring-4 ring-emerald-400" : "ring-slate-200"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Order Code
          </p>
          <p className="text-5xl font-black leading-none tracking-widest text-emerald-600">
            {order.order_code}
          </p>
        </div>
        <div className="text-right">
          {fresh && (
            <span className="mb-1 inline-block rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-bold text-white">
              NEW
            </span>
          )}
          <p className="text-base font-bold text-slate-900">
            {order.customer_name}
          </p>
          <p className="text-xs text-slate-500">{formatTime(order.created_at)}</p>
        </div>
      </div>

      <ul className="mt-4 space-y-3">
        {files.length === 0 && (
          <li className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">
            This order has no files.
          </li>
        )}
        {files.map((file, index) => {
          const kind = resolveKind(file);
          const canPrint = kind.isPdf || kind.isImage;
          const copies =
            typeof file.copies === "number" && file.copies > 0
              ? Math.floor(file.copies)
              : 1;
          const isColor = file.color === "Color";
          const isDouble = file.sides === "Double";
          const key = `${order.id}:${index}`;
          const printing = busyKey === `${key}:print`;
          const downloading = busyKey === `${key}:download`;
          const size = formatSize(file.size);

          return (
            <li
              key={`${file.path}-${index}`}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-3"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-slate-500 ring-1 ring-slate-200">
                  {kind.isImage ? (
                    <ImageIcon className="h-5 w-5 text-sky-600" />
                  ) : (
                    <FileText className="h-5 w-5 text-red-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {file.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {kind.isPdf ? "PDF" : kind.isImage ? "Image" : "File"}
                    {size ? ` · ${size}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone="dark">
                      {copies} {copies === 1 ? "copy" : "copies"}
                    </Badge>
                    <Badge tone={isColor ? "color" : "gray"}>
                      {isColor ? "Color" : "B&W"}
                    </Badge>
                    <Badge tone="blue">
                      {isDouble ? "Double side" : "Single side"}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onPrintNow(order, file, index)}
                  disabled={!canPrint || busyKey !== null || deleting}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {printing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Printer className="h-4 w-4" />
                  )}
                  Print Now
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(order, file, index)}
                  disabled={busyKey !== null || deleting}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {downloading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => onOpen(file)}
                  disabled={deleting}
                  className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open File
                </button>
                {kind.isImage && (
                  <button
                    type="button"
                    onClick={() => onAdjust(order, file)}
                    disabled={deleting}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <RotateCw className="h-4 w-4" />
                    Adjust / Rotate
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() => onDone(order)}
        disabled={deleting || busyKey !== null}
        className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 text-base font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {deleting ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            Deleting files…
          </>
        ) : (
          <>
            <Trash2 className="h-5 w-5" />
            Done &amp; Delete Files
          </>
        )}
      </button>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Dashboard (only mounted after unlock)                               */
/* ------------------------------------------------------------------ */

function ShopDashboard({ onLock }: { onLock: () => void }) {
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus>("connecting");
  const [soundOn, setSoundOn] = useState<boolean>(true);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [adjust, setAdjust] = useState<AdjustTarget | null>(null);

  const ordersRef = useRef<PrintOrder[]>([]);
  const soundOnRef = useRef<boolean>(true);
  const audioRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const ensureAudio = useCallback((): AudioContext | null => {
    if (!audioRef.current) {
      const Ctor = getAudioContextCtor();
      if (!Ctor) return null;
      try {
        audioRef.current = new Ctor();
      } catch {
        return null;
      }
    }
    const ctx = audioRef.current;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  }, []);

  const playBeep = useCallback(() => {
    if (!soundOnRef.current) return;
    const ctx = ensureAudio();
    if (!ctx) return;

    const play = () => {
      const now = ctx.currentTime;
      [880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + i * 0.16;
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.15);
      });
    };

    if (ctx.state === "suspended") {
      ctx
        .resume()
        .then(play)
        .catch(() => undefined);
    } else {
      play();
    }
  }, [ensureAudio]);

  useEffect(() => {
    const unlock = () => {
      ensureAudio();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [ensureAudio]);

  useEffect(() => {
    return () => {
      const ctx = audioRef.current;
      audioRef.current = null;
      if (ctx) void ctx.close().catch(() => undefined);
    };
  }, []);

  const fetchOrders = useCallback(async () => {
    const { data, error } = await supabase
      .from("print_orders")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (error) {
      setLoadError(error.message);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setOrders(sortNewestFirst((data ?? []) as PrintOrder[]));
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchOrders();

    const channel = supabase
      .channel("shop-live-queue")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "print_orders" },
        (payload: RealtimePostgresChangesPayload<PrintOrder>) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new;
            if (row.status !== "pending") return;
            if (ordersRef.current.some((o) => o.id === row.id)) return;

            playBeep();
            setOrders((prev) =>
              prev.some((o) => o.id === row.id)
                ? prev
                : sortNewestFirst([...prev, row])
            );
            setFreshIds((prev) => new Set(prev).add(row.id));
            window.setTimeout(() => {
              setFreshIds((prev) => {
                const next = new Set(prev);
                next.delete(row.id);
                return next;
              });
            }, 8000);
          } else if (payload.eventType === "UPDATE") {
            const row = payload.new;
            if (row.status !== "pending") {
              setOrders((prev) => prev.filter((o) => o.id !== row.id));
            } else {
              setOrders((prev) =>
                prev.some((o) => o.id === row.id)
                  ? prev.map((o) => (o.id === row.id ? row : o))
                  : sortNewestFirst([...prev, row])
              );
            }
          } else if (payload.eventType === "DELETE") {
            const oldId = payload.old.id;
            if (oldId) {
              setOrders((prev) => prev.filter((o) => o.id !== oldId));
            }
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setLive("live");
          void fetchOrders();
        } else if ((status as string) === "CONNECTING" || (status as string) === "JOINING") {
          setLive("connecting");
        } else {
          setLive("offline");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchOrders, playBeep]);

  const handleOpen = (file: ShopFile) => {
    setNotice(null);
    const opened = window.open(file.url, "_blank", "noopener,noreferrer");
    if (!opened) {
      setNotice({
        kind: "error",
        text: "Your browser blocked the new tab. Allow pop-ups for this site and try again.",
      });
    }
  };

  const handlePrintNow = async (
    order: PrintOrder,
    file: ShopFile,
    index: number
  ) => {
    if (busyKey) return;
    const kind = resolveKind(file);
    if (!kind.isPdf && !kind.isImage) {
      setNotice({
        kind: "error",
        text: `"${file.name}" is not a PDF or image. Use Download instead.`,
      });
      return;
    }

    // Open the window synchronously inside the click so pop-up blockers allow it.
    const win = window.open("", "_blank");
    if (!win) {
      setNotice({
        kind: "error",
        text: "Your browser blocked the print window. Allow pop-ups for this site and try again.",
      });
      return;
    }
    try {
      win.document.title = "Loading…";
      win.document.body.style.cssText =
        "margin:0;font-family:system-ui,sans-serif;color:#64748b;display:flex;align-items:center;justify-content:center;height:100vh;";
      win.document.body.textContent = "Loading file…";
    } catch {
      // loading text is optional
    }

    setBusyKey(`${order.id}:${index}:print`);
    setNotice(null);
    try {
      const blob = await fetchBlob(file.url, kind.mime);
      const blobUrl = URL.createObjectURL(blob);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10 * 60 * 1000);

      if (kind.isPdf) {
        win.location.href = blobUrl;
        setNotice({
          kind: "success",
          text: `Opened "${file.name}". Press the print button in the PDF viewer.`,
        });
      } else {
        await printImageInWindow(win, blobUrl, file.name);
        setNotice({
          kind: "success",
          text: `Print dialog opened for "${file.name}".`,
        });
      }
    } catch (e) {
      try {
        win.close();
      } catch {
        // ignore
      }
      setNotice({
        kind: "error",
        text: e instanceof Error ? e.message : "Could not print this file.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownload = async (
    order: PrintOrder,
    file: ShopFile,
    index: number
  ) => {
    if (busyKey) return;
    const kind = resolveKind(file);

    setBusyKey(`${order.id}:${index}:download`);
    setNotice(null);
    try {
      const blob = await fetchBlob(file.url, kind.mime);
      triggerDownload(blob, file.name);
      setNotice({
        kind: "success",
        text: `Downloaded "${file.name}".`,
      });
    } catch (e) {
      setNotice({
        kind: "error",
        text: e instanceof Error ? e.message : "Could not download this file.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDone = async (order: PrintOrder) => {
    if (deletingId) return;
    const ok = window.confirm(
      `Delete all files for order ${order.order_code} and mark it as done?`
    );
    if (!ok) return;

    setDeletingId(order.id);
    setNotice(null);
    try {
      const paths = getFiles(order)
        .map((f) => f.path)
        .filter((p): p is string => typeof p === "string" && p.length > 0);

      if (paths.length > 0) {
        const { error: removeError } = await supabase.storage
          .from(PRINT_FILES_BUCKET)
          .remove(paths);
        if (removeError) {
          throw new Error(`Could not delete files: ${removeError.message}`);
        }
      }

      const { data, error: updateError } = await supabase
        .from("print_orders")
        .update({ status: "completed" })
        .eq("id", order.id)
        .select("id");

      if (updateError) {
        throw new Error(`Could not update the order: ${updateError.message}`);
      }
      if (!data || data.length === 0) {
        throw new Error(
          "The order could not be updated. Check your Supabase update policy."
        );
      }

      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      setAdjust((prev) => (prev && prev.orderId === order.id ? null : prev));
      setNotice({
        kind: "success",
        text: `Order ${order.order_code} completed and files deleted.`,
      });
    } catch (e) {
      setNotice({
        kind: "error",
        text: e instanceof Error ? e.message : "Something went wrong.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    soundOnRef.current = next;
    if (next) {
      playBeep();
    }
  };

  const liveLabel =
    live === "live" ? "Live" : live === "connecting" ? "Connecting…" : "Offline";

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold leading-tight text-slate-900">
                Krishna Telecom — QRsePrint
              </h1>
              <p className="text-xs text-slate-500">
                Shop Queue · {orders.length} pending{" "}
                {orders.length === 1 ? "order" : "orders"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                live === "live"
                  ? "bg-emerald-100 text-emerald-700"
                  : live === "connecting"
                  ? "bg-amber-100 text-amber-700"
                  : "bg-red-100 text-red-700"
              }`}
            >
              {live === "offline" ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              {liveLabel}
            </span>
            <button
              type="button"
              onClick={toggleSound}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              aria-pressed={soundOn}
            >
              {soundOn ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
              Sound {soundOn ? "on" : "off"}
            </button>
            <button
              type="button"
              onClick={() => void fetchOrders()}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
              aria-label="Refresh orders"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <Link
              href="/qr"
              className="flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <QrCode className="h-4 w-4" />
              Counter QR
            </Link>
            <button
              type="button"
              onClick={onLock}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Lock className="h-4 w-4" />
              Lock
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-5">
        {notice && (
          <div
            className={`mb-4 flex items-start justify-between gap-3 rounded-2xl p-3 text-sm ${
              notice.kind === "error"
                ? "bg-red-50 text-red-700"
                : "bg-emerald-50 text-emerald-700"
            }`}
            role="status"
          >
            <span className="flex items-start gap-2">
              {notice.kind === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="shrink-0 rounded-full p-1 hover:bg-black/5"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loadError && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Could not load orders: {loadError}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl bg-white px-6 py-20 text-center shadow-sm">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <Inbox className="h-7 w-7" />
            </div>
            <p className="mt-4 text-lg font-bold text-slate-900">
              No pending orders
            </p>
            <p className="mt-1 text-sm text-slate-500">
              New orders will appear here instantly.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                fresh={freshIds.has(order.id)}
                busyKey={busyKey}
                deleting={deletingId === order.id}
                onOpen={handleOpen}
                onPrintNow={handlePrintNow}
                onDownload={handleDownload}
                onAdjust={(o, file) => setAdjust({ orderId: o.id, file })}
                onDone={handleDone}
              />
            ))}
          </div>
        )}
      </div>

      {adjust && (
        <AdjustModal
          key={`${adjust.orderId}:${adjust.file.path}`}
          file={adjust.file}
          onClose={() => setAdjust(null)}
        />
      )}
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Page (password gate)                                                */
/* ------------------------------------------------------------------ */

export default function ShopPage() {
  const [auth, setAuth] = useState<AuthState>("checking");

  useEffect(() => {
    let unlocked = false;
    try {
      unlocked = window.localStorage.getItem(UNLOCK_KEY) === "true";
    } catch {
      unlocked = false;
    }
    setAuth(unlocked ? "unlocked" : "locked");

    const onStorage = (e: StorageEvent) => {
      if (e.key === UNLOCK_KEY && e.newValue !== "true") {
        setAuth("locked");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const handleUnlock = () => {
    try {
      window.localStorage.setItem(UNLOCK_KEY, "true");
    } catch {
      // storage unavailable: stay unlocked for this session only
    }
    setAuth("unlocked");
  };

  const handleLock = () => {
    try {
      window.localStorage.removeItem(UNLOCK_KEY);
    } catch {
      // ignore
    }
    setAuth("locked");
  };

  if (auth === "checking") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </main>
    );
  }

  if (auth === "locked") {
    return <LockScreen onUnlock={handleUnlock} />;
  }

  return <ShopDashboard onLock={handleLock} />;
}