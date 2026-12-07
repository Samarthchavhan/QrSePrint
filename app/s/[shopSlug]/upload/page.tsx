"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Grid,
  Loader2,
  Lock,
  LogOut,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { supabase, PRINT_FILES_BUCKET } from "@/lib/supabase";
import type {
  PageLayoutOption,
  PrintOrder,
  PrintOrderFile,
  ShopAccount,
} from "@/lib/supabase";

type Toast = {
  kind: "success" | "error";
  text: string;
};

type LiveStatus = "connecting" | "live" | "offline";

const ACTIVE_STATUSES: string[] = ["pending", "printing"];
const LAYOUT_OPTIONS: PageLayoutOption[] = ["1/1", "1/2", "1/4", "1/6", "1/8"];

const SLOT_COUNT: Record<PageLayoutOption, number> = {
  "1/1": 1,
  "1/2": 2,
  "1/4": 4,
  "1/6": 6,
  "1/8": 8,
};

const GRID_CLASS: Record<PageLayoutOption, string> = {
  "1/1": "grid-cols-1",
  "1/2": "grid-cols-1 grid-rows-2",
  "1/4": "grid-cols-2 grid-rows-2",
  "1/6": "grid-cols-2 grid-rows-3",
  "1/8": "grid-cols-2 grid-rows-4",
};

function authKey(slug: string): string {
  return `qrseprint_shop_auth_${slug}`;
}

function isPdfFile(file: PrintOrderFile): boolean {
  return (
    (file.type || "").toLowerCase().includes("pdf") ||
    (file.name || "").toLowerCase().endsWith(".pdf")
  );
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

function sortOldestFirst(list: PrintOrder[]): PrintOrder[] {
  return [...list].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

function getFiles(order: PrintOrder): PrintOrderFile[] {
  return Array.isArray(order.files) ? order.files : [];
}

function resolveLayout(value: string | undefined): PageLayoutOption {
  return LAYOUT_OPTIONS.find((option) => option === value) ?? "1/1";
}

async function fetchBlob(url: string, mime: string): Promise<Blob> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Could not download the file (error ${res.status}).`);
  }
  const blob = await res.blob();
  return new Blob([blob], { type: mime });
}

function saveBlob(blob: Blob, filename: string): void {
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

function StatusCard({ title, message }: { title: string; message: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-lg">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold leading-tight">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
      </div>
    </main>
  );
}

function PasscodeGate({
  shop,
  onUnlock,
}: {
  shop: ShopAccount;
  onUnlock: () => void;
}) {
  const [passcode, setPasscode] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (passcode === shop.passcode) {
      setError(null);
      onUnlock();
    } else {
      setError("Wrong passcode. Please try again.");
      setPasscode("");
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-lg"
      >
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold leading-tight">
            {shop.shop_name}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            QRsePrint · Enter the shop passcode to continue
          </p>
        </div>

        <label
          htmlFor="shop-passcode"
          className="mt-6 block text-sm font-medium text-slate-700"
        >
          Shop Passcode
        </label>
        <input
          id="shop-passcode"
          type="password"
          value={passcode}
          onChange={(e) => {
            setPasscode(e.target.value);
            if (error) setError(null);
          }}
          autoComplete="current-password"
          autoFocus
          placeholder="Enter passcode"
          className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
        />

        {error && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={passcode.length === 0}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <Lock className="h-5 w-5" />
          Unlock Dashboard
        </button>
      </form>
    </main>
  );
}

function PrintSheetModal({
  file,
  layout,
  onLayoutChange,
  onClose,
}: {
  file: PrintOrderFile;
  layout: PageLayoutOption;
  onLayoutChange: (next: PageLayoutOption) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const slots = Array.from({ length: SLOT_COUNT[layout] }, (_, i) => i);

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col overflow-auto bg-slate-200 print:static print:block print:overflow-visible print:bg-white"
      role="dialog"
      aria-modal="true"
      aria-label="A4 print sheet preview"
    >
      <style>{`
        @page { size: A4 portrait; margin: 0; }
        .print-sheet, .print-sheet * {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      `}</style>

      <div className="print:hidden sticky top-0 z-10 border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">A4 Print Sheet</p>
            <p className="truncate text-xs text-slate-500">{file.name}</p>
          </div>

          <div
            className="flex rounded-xl bg-slate-100 p-1"
            role="group"
            aria-label="Copies per A4 page"
          >
            {LAYOUT_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onLayoutChange(option)}
                aria-pressed={layout === option}
                className={`rounded-lg px-3 py-1.5 text-sm font-bold transition ${
                  layout === option
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-200"
                }`}
              >
                {option}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              <Printer className="h-4 w-4" />
              Print A4 Sheet
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
              Close
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 p-4 print:p-0">
        <div className="print-sheet mx-auto h-[297mm] w-[210mm] shrink-0 bg-white p-[6mm] shadow-xl print:m-0 print:h-[296mm] print:overflow-hidden print:shadow-none">
          <div className={`grid h-full w-full ${GRID_CLASS[layout]}`}>
            {slots.map((slot) => (
              <img
                key={slot}
                src={file.url}
                alt={file.name}
                className="w-full h-full object-contain border border-dashed border-slate-300 p-1"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ShopQueue({
  shop,
  onLock,
}: {
  shop: ShopAccount;
  onLock: () => void;
}) {
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [live, setLive] = useState<LiveStatus>("connecting");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [printSheetFile, setPrintSheetFile] = useState<PrintOrderFile | null>(
    null
  );
  const [sheetLayout, setSheetLayout] = useState<PageLayoutOption>("1/1");

  const toastTimer = useRef<number | undefined>(undefined);
  const copyTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((next: Toast) => {
    setToast(next);
    if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
      if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const fetchOrders = useCallback(async () => {
    const { data, error } = await supabase
      .from("print_orders")
      .select("*")
      .eq("shop_slug", shop.slug)
      .in("status", ACTIVE_STATUSES)
      .order("created_at", { ascending: true });

    if (error) {
      setLoadError(error.message);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setOrders(sortOldestFirst((data ?? []) as PrintOrder[]));
    setLoading(false);
  }, [shop.slug]);

  useEffect(() => {
    void fetchOrders();

    const channel = supabase
      .channel(`shop-queue-${shop.slug}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "print_orders",
          filter: `shop_slug=eq.${shop.slug}`,
        },
        (payload: RealtimePostgresChangesPayload<PrintOrder>) => {
          if (payload.eventType === "DELETE") {
            const oldId = payload.old.id;
            if (oldId) setOrders((prev) => prev.filter((o) => o.id !== oldId));
            return;
          }
          const row = payload.new;
          if (row.shop_slug !== shop.slug) return;
          if (!ACTIVE_STATUSES.includes(row.status)) {
            setOrders((prev) => prev.filter((o) => o.id !== row.id));
            return;
          }
          setOrders((prev) =>
            prev.some((o) => o.id === row.id)
              ? prev.map((o) => (o.id === row.id ? row : o))
              : sortOldestFirst([...prev, row])
          );
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setLive("live");
          void fetchOrders();
        } else if (
          (status as string) === "CONNECTING" ||
          (status as string) === "JOINING"
        ) {
          setLive("connecting");
        } else {
          setLive("offline");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [shop.slug, fetchOrders]);

  const handlePrintSheet = (file: PrintOrderFile) => {
    if (isPdfFile(file)) {
      const opened = window.open(file.url, "_blank", "noopener,noreferrer");
      if (!opened) {
        showToast({
          kind: "error",
          text: "Your browser blocked the new tab. Allow pop-ups for this site and try again.",
        });
      }
      return;
    }
    setSheetLayout(resolveLayout(file.layout));
    setPrintSheetFile(file);
  };

  const handleCopyPassword = async (key: string, password: string) => {
    try {
      await navigator.clipboard.writeText(password);
      setCopiedKey(key);
      if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast({ kind: "error", text: "Could not copy the password." });
    }
  };

  const handleDownload = async (
    order: PrintOrder,
    file: PrintOrderFile,
    index: number
  ) => {
    if (busyKey) return;
    setBusyKey(`${order.id}:${index}:download`);
    try {
      const blob = await fetchBlob(
        file.url,
        isPdfFile(file) ? "application/pdf" : file.type || "application/octet-stream"
      );
      saveBlob(blob, file.name);
      showToast({ kind: "success", text: `Downloaded "${file.name}".` });
    } catch (e) {
      showToast({
        kind: "error",
        text: e instanceof Error ? e.message : "Could not download this file.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleComplete = async (order: PrintOrder) => {
    if (completingId) return;
    const ok = window.confirm(
      `Delete all files for order ${order.order_code} and mark it completed?`
    );
    if (!ok) return;

    setCompletingId(order.id);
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
        .eq("shop_slug", shop.slug)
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
      setPrintSheetFile((current) =>
        current && getFiles(order).some((f) => f.path === current.path)
          ? null
          : current
      );
      showToast({
        kind: "success",
        text: `Order ${order.order_code} completed and files deleted.`,
      });
    } catch (e) {
      showToast({
        kind: "error",
        text: e instanceof Error ? e.message : "Something went wrong.",
      });
    } finally {
      setCompletingId(null);
    }
  };

  const liveLabel =
    live === "live" ? "Live" : live === "connecting" ? "Connecting…" : "Offline";

  return (
    <>
      <main className="min-h-screen bg-slate-50 text-slate-900 print:hidden">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Printer className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-extrabold leading-tight">
                  {shop.shop_name}
                </h1>
                <p className="text-xs text-slate-500">
                  {orders.length} in queue ·{" "}
                  <span
                    className={
                      live === "live"
                        ? "font-semibold text-emerald-600"
                        : live === "connecting"
                        ? "font-semibold text-amber-600"
                        : "font-semibold text-red-600"
                    }
                  >
                    {liveLabel}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchOrders()}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
                aria-label="Refresh orders"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
              <Link
                href={`/s/${shop.slug}/qr`}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <QrCode className="h-4 w-4" />
                Counter QR
              </Link>
              <Link
                href="/guide"
                className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <BookOpen className="h-4 w-4" />
                Manual
              </Link>
              <button
                type="button"
                onClick={onLock}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <LogOut className="h-4 w-4" />
                Lock
              </button>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-5xl px-4 py-5">
          {toast && (
            <div
              className={`mb-4 flex items-start gap-2 rounded-2xl p-3 text-sm ${
                toast.kind === "error"
                  ? "bg-red-50 text-red-700"
                  : "bg-emerald-50 text-emerald-700"
              }`}
              role="status"
            >
              {toast.kind === "error" ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          )}

          {loadError && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Could not load orders: {loadError}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-24 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-20 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Printer className="h-7 w-7" />
              </div>
              <p className="mt-4 text-lg font-bold">No orders in the queue</p>
              <p className="mt-1 text-sm text-slate-500">
                New customer uploads will appear here instantly.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {orders.map((order) => {
                const files = getFiles(order);
                const completing = completingId === order.id;
                return (
                  <article
                    key={order.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5"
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
                        <p className="text-base font-bold">{order.customer_name}</p>
                        <p className="text-xs text-slate-500">
                          {formatTime(order.created_at)}
                        </p>
                      </div>
                    </div>

                    <ul className="mt-4 space-y-3">
                      {files.length === 0 && (
                        <li className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">
                          This order has no files.
                        </li>
                      )}
                      {files.map((file, index) => {
                        const size = formatSize(file.size);
                        const pdf = isPdfFile(file);
                        const downloading =
                          busyKey === `${order.id}:${index}:download`;
                        const copyKey = `${order.id}:${index}:pw`;
                        const copied = copiedKey === copyKey;
                        return (
                          <li
                            key={`${file.path}-${index}`}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                          >
                            <div className="flex items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white ring-1 ring-slate-200">
                                <FileText
                                  className={`h-5 w-5 ${
                                    pdf ? "text-red-500" : "text-sky-600"
                                  }`}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">
                                  {file.name}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {pdf ? "PDF" : "Image"}
                                  {size ? ` · ${size}` : ""}
                                </p>
                              </div>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-700">
                                <Grid className="h-3 w-3" />
                                {`Layout: ${file.layout || "1/1"}`}
                              </span>
                              {file.pdfPassword && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                                  <Lock className="h-3 w-3" />
                                  {`Password: ${file.pdfPassword}`}
                                </span>
                              )}
                            </div>

                            {file.pdfPassword && (
                              <div className="mt-2 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyPassword(
                                      copyKey,
                                      file.pdfPassword ?? ""
                                    )
                                  }
                                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-50 px-3 text-xs font-bold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                                >
                                  {copied ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  {copied ? "Copied" : "Copy Password"}
                                </button>
                                <a
                                  href={file.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  Open PDF Viewer
                                </a>
                              </div>
                            )}

                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handlePrintSheet(file)}
                                disabled={completing}
                                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Printer className="h-4 w-4" />
                                Print Sheet / Print Now
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDownload(order, file, index)
                                }
                                disabled={busyKey !== null || completing}
                                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {downloading ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Download className="h-4 w-4" />
                                )}
                                Download
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    <button
                      type="button"
                      onClick={() => void handleComplete(order)}
                      disabled={completing || busyKey !== null}
                      className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-base font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {completing ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" />
                          Deleting files…
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-5 w-5" />
                          Complete &amp; Auto-Delete
                        </>
                      )}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {printSheetFile && (
        <PrintSheetModal
          file={printSheetFile}
          layout={sheetLayout}
          onLayoutChange={setSheetLayout}
          onClose={() => setPrintSheetFile(null)}
        />
      )}
    </>
  );
}

export default function ShopDashboardPage() {
  const params = useParams<{ shopSlug: string }>();
  const shopSlug = params?.shopSlug ?? "";

  const [shop, setShop] = useState<ShopAccount | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<boolean>(false);

  useEffect(() => {
    if (!shopSlug) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    supabase
      .from("shops")
      .select("*")
      .eq("slug", shopSlug)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLoadError(error.message);
          setShop(null);
          setLoading(false);
          return;
        }
        const found = (data as ShopAccount | null) ?? null;
        setShop(found);
        if (found) {
          let stored: string | null = null;
          try {
            stored = window.localStorage.getItem(authKey(found.slug));
          } catch {
            stored = null;
          }
          setUnlocked(stored !== null && stored === found.passcode);
        }
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shopSlug]);

  const handleUnlock = () => {
    if (!shop) return;
    try {
      window.localStorage.setItem(authKey(shop.slug), shop.passcode);
    } catch {
      setUnlocked(true);
      return;
    }
    setUnlocked(true);
  };

  const handleLock = () => {
    if (!shop) return;
    try {
      window.localStorage.removeItem(authKey(shop.slug));
    } catch {
      setUnlocked(false);
      return;
    }
    setUnlocked(false);
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </main>
    );
  }

  if (loadError) {
    return (
      <StatusCard
        title="Could Not Load Shop"
        message={`Something went wrong: ${loadError}`}
      />
    );
  }

  if (!shop) {
    return (
      <StatusCard
        title="Shop Not Found"
        message="This shop link is not valid. Please check the address or contact the QRsePrint administrator."
      />
    );
  }

  if (!shop.is_active) {
    return (
      <StatusCard
        title="Subscription Paused"
        message="Access to this shop dashboard is temporarily suspended. Contact QRsePrint Admin."
      />
    );
  }

  if (!unlocked) {
    return <PasscodeGate shop={shop} onUnlock={handleUnlock} />;
  }

  return <ShopQueue shop={shop} onLock={handleLock} />;
}