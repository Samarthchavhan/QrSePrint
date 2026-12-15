"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  ImageIcon,
  Loader2,
  Lock,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { supabase, PRINT_FILES_BUCKET } from "@/lib/supabase";
import type {
  PageLayoutOption,
  PrintOrderFile,
  ShopAccount,
} from "@/lib/supabase";

type ColorMode = "BW" | "COLOR";

type ShopWithValidity = ShopAccount & {
  valid_until?: string | null;
};

type FileItem = {
  id: string;
  file: File;
  previewUrl: string | null;
  isImage: boolean;
  layout: PageLayoutOption;
  pdfPassword: string;
  colorMode: ColorMode;
  copies: number;
};

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_CODE_ATTEMPTS = 8;
const MAX_COPIES = 99;
const LAYOUT_OPTIONS: PageLayoutOption[] = ["1/1", "1/2", "1/4", "1/6", "1/8"];
const COPY_PRESETS: number[] = [1, 2, 5, 10];

const PRIVACY_TEXT =
  "Privacy First: Documents auto-delete permanently within 1 hour.";
const INACTIVE_MESSAGE =
  "This print counter is currently inactive. Please ask the shopkeeper at the counter.";

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function resolveMime(file: File): string | null {
  if (
    file.type === "application/pdf" ||
    file.type === "image/jpeg" ||
    file.type === "image/png"
  ) {
    return file.type;
  }
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".png")) return "image/png";
  return null;
}

function isPdf(file: File): boolean {
  return (
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function clampCopies(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_COPIES, Math.max(1, Math.round(value)));
}

function isShopUsable(shop: ShopWithValidity): boolean {
  if (!shop.is_active) return false;
  if (shop.valid_until) {
    const expiry = new Date(shop.valid_until);
    if (!Number.isNaN(expiry.getTime()) && expiry <= new Date()) return false;
  }
  return true;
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

function PrivacyBadge() {
  return (
    <div
      className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-900"
      role="note"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
        <ShieldCheck className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold leading-snug">{PRIVACY_TEXT}</p>
    </div>
  );
}

export default function ShopUploadPage() {
  const params = useParams<{ shopSlug: string }>();
  const shopSlug = params?.shopSlug ?? "";

  const [shop, setShop] = useState<ShopWithValidity | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [items, setItems] = useState<FileItem[]>([]);
  const [customerName, setCustomerName] = useState<string>("");
  const [errors, setErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [progress, setProgress] = useState<string>("");
  const [orderCode, setOrderCode] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<FileItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => {
        if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
      });
    };
  }, []);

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
        } else {
          setShop((data as ShopWithValidity | null) ?? null);
        }
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shopSlug]);

  const handleFilesSelected = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const newErrors: string[] = [];
    const accepted: FileItem[] = [];

    Array.from(list).forEach((file) => {
      const mime = resolveMime(file);
      if (!mime) {
        newErrors.push(`"${file.name}" is not a PDF, JPG, or PNG file.`);
        return;
      }
      if (file.size === 0) {
        newErrors.push(`"${file.name}" is empty.`);
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        newErrors.push(
          `"${file.name}" is ${formatSize(file.size)}. Maximum is 25 MB per file.`
        );
        return;
      }
      const isImage = mime !== "application/pdf";
      accepted.push({
        id: makeId(),
        file,
        previewUrl: isImage ? URL.createObjectURL(file) : null,
        isImage,
        layout: "1/1",
        pdfPassword: "",
        colorMode: "BW",
        copies: 1,
      });
    });

    setErrors(newErrors);
    setSubmitError(null);
    if (accepted.length > 0) {
      setItems((prev) => [...prev, ...accepted]);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const updateItem = (id: string, patch: Partial<FileItem>) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
    );
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((it) => it.id !== id);
    });
  };

  const resetAll = () => {
    items.forEach((it) => {
      if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    });
    setItems([]);
    setCustomerName("");
    setErrors([]);
    setSubmitError(null);
    setOrderCode(null);
  };

  const handleSubmit = async () => {
    if (!shop || submitting) return;

    // Re-check validity at submit time in case the shop expired while the page was open.
    if (!isShopUsable(shop)) {
      setSubmitError(INACTIVE_MESSAGE);
      return;
    }

    if (items.length === 0) {
      setSubmitError("Please select at least 1 file to send.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setErrors([]);

    const uploadedPaths: string[] = [];

    try {
      const records: PrintOrderFile[] = [];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const file = item.file;
        setProgress(`Uploading file ${i + 1} of ${items.length}…`);

        const path = `${shop.slug}/${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 7)}-${file.name.replace(/[^a-zA-Z0-9.]/g, "")}`;
        const mime = resolveMime(file) ?? "application/octet-stream";

        const { error: uploadError } = await supabase.storage
          .from(PRINT_FILES_BUCKET)
          .upload(path, file, {
            contentType: mime,
            cacheControl: "3600",
            upsert: false,
          });

        if (uploadError) {
          throw new Error(
            `Could not upload "${file.name}": ${uploadError.message}`
          );
        }
        uploadedPaths.push(path);

        const { data: urlData } = supabase.storage
          .from(PRINT_FILES_BUCKET)
          .getPublicUrl(path);

        records.push({
          name: file.name,
          path,
          url: urlData.publicUrl,
          size: file.size,
          type: mime,
          layout: item.layout,
          colorMode: item.colorMode,
          copies: item.copies,
          ...(item.pdfPassword.trim()
            ? { pdfPassword: item.pdfPassword.trim() }
            : {}),
        });
      }

      setProgress("Sending to counter…");

      let finalCode: string | null = null;

      for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
        const candidate = Math.floor(1000 + Math.random() * 9000).toString();
        const { error: insertError } = await supabase
          .from("print_orders")
          .insert({
            order_code: candidate,
            customer_name: customerName.trim() || "Walk-in Customer",
            files: records,
            status: "pending",
            shop_slug: shop.slug,
          });

        if (!insertError) {
          finalCode = candidate;
          break;
        }
        if (insertError.code !== "23505") {
          throw new Error(`Could not save your order: ${insertError.message}`);
        }
      }

      if (!finalCode) {
        throw new Error(
          "Could not generate a unique order code. Please try again."
        );
      }

      setOrderCode(finalCode);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      if (uploadedPaths.length > 0) {
        try {
          await supabase.storage.from(PRINT_FILES_BUCKET).remove(uploadedPaths);
        } catch {
          setSubmitError(
            "Something went wrong and some files could not be cleaned up."
          );
        }
      }
      setSubmitError((prev) =>
        prev ??
        (e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.")
      );
    } finally {
      setSubmitting(false);
      setProgress("");
    }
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
        message="This shop link is not valid. Please check the address or scan the QR code at the counter again."
      />
    );
  }

  if (!isShopUsable(shop)) {
    return (
      <StatusCard title="Print Counter Inactive" message={INACTIVE_MESSAGE} />
    );
  }

  const totalSize = items.reduce((sum, it) => sum + it.file.size, 0);

  return (
    <main className="mx-auto min-h-screen w-full max-w-md bg-slate-50 pb-32 text-slate-900 sm:max-w-xl">
      <header className="bg-white px-5 pb-5 pt-8 shadow-sm">
        <h1 className="break-words text-2xl font-extrabold leading-tight tracking-tight">
          {shop.shop_name}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Scan2Print · Upload files to print at the counter
        </p>
        <div className="mt-4">
          <PrivacyBadge />
        </div>
      </header>

      {orderCode ? (
        <section className="px-4 pt-6">
          <div className="rounded-3xl bg-white p-6 text-center shadow-lg ring-1 ring-emerald-100">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-xl font-bold">Sent to {shop.shop_name}!</h2>

            <div className="mt-6 rounded-2xl bg-emerald-600 px-4 py-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-100">
                Your 4-Digit Order Code
              </p>
              <p className="mt-2 text-7xl font-black tracking-[0.2em] text-white">
                {orderCode}
              </p>
            </div>

            <p className="mt-5 text-base font-bold text-slate-900">
              Tell this code at the counter
            </p>
            <p className="mt-0.5 text-base font-bold text-emerald-700">
              काउंटरवर हा कोड सांगा
            </p>

            <div className="mt-5 text-left">
              <PrivacyBadge />
            </div>

            <button
              type="button"
              onClick={resetAll}
              className="mt-6 w-full rounded-2xl border border-slate-200 bg-white py-3.5 text-base font-semibold text-slate-800 active:bg-slate-50"
            >
              Send More Files
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="px-4 pt-5">
            <input
              ref={fileInputRef}
              id="file-picker"
              type="file"
              multiple
              accept="image/*,application/pdf"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <label
              htmlFor="file-picker"
              className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed border-emerald-300 bg-white px-4 py-8 text-center active:bg-emerald-50"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-base font-semibold">Tap to choose files</p>
              <p className="mt-1 text-xs text-slate-500">
                PDF, JPG or PNG · up to 25 MB each
              </p>
            </label>

            {errors.length > 0 && (
              <div className="mt-3 space-y-1 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {errors.map((err, idx) => (
                  <p key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{err}</span>
                  </p>
                ))}
              </div>
            )}
          </section>

          {items.length > 0 && (
            <section className="mt-5 space-y-3 px-4">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                  Your files ({items.length})
                </h2>
                <span className="text-xs text-slate-400">
                  {formatSize(totalSize)} total
                </span>
              </div>

              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                      {item.isImage && item.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <FileText className="h-6 w-6 text-red-500" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {item.file.name}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        {item.isImage ? (
                          <ImageIcon className="h-3.5 w-3.5" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" />
                        )}
                        {item.isImage ? "Image" : "PDF"} ·{" "}
                        {formatSize(item.file.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      disabled={submitting}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 active:bg-red-50 active:text-red-500 disabled:opacity-50"
                      aria-label={`Remove ${item.file.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                    <div>
                      <p className="mb-1.5 text-xs font-semibold text-slate-700">
                        Print Mode
                      </p>
                      <div
                        className="grid grid-cols-2 rounded-xl bg-slate-100 p-1"
                        role="group"
                        aria-label={`Print mode for ${item.file.name}`}
                      >
                        <button
                          type="button"
                          onClick={() => updateItem(item.id, { colorMode: "BW" })}
                          disabled={submitting}
                          aria-pressed={item.colorMode === "BW"}
                          className={`rounded-lg px-2 py-2 text-xs font-bold transition disabled:opacity-60 ${
                            item.colorMode === "BW"
                              ? "bg-slate-900 text-white shadow-sm"
                              : "text-slate-600 active:bg-slate-200"
                          }`}
                        >
                          B&amp;W / ब्लॅक अँड व्हाइट
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateItem(item.id, { colorMode: "COLOR" })
                          }
                          disabled={submitting}
                          aria-pressed={item.colorMode === "COLOR"}
                          className={`rounded-lg px-2 py-2 text-xs font-bold transition disabled:opacity-60 ${
                            item.colorMode === "COLOR"
                              ? "bg-fuchsia-600 text-white shadow-sm"
                              : "text-slate-600 active:bg-slate-200"
                          }`}
                        >
                          Color / कलर
                        </button>
                      </div>
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-semibold text-slate-700">
                        Copies
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center rounded-xl bg-slate-100 p-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(item.id, {
                                copies: clampCopies(item.copies - 1),
                              })
                            }
                            disabled={submitting || item.copies <= 1}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 active:bg-slate-200 disabled:opacity-40"
                            aria-label="Decrease copies"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span
                            className="w-10 text-center text-base font-black text-slate-900"
                            aria-live="polite"
                          >
                            {item.copies}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(item.id, {
                                copies: clampCopies(item.copies + 1),
                              })
                            }
                            disabled={submitting || item.copies >= MAX_COPIES}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 active:bg-slate-200 disabled:opacity-40"
                            aria-label="Increase copies"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>

                        <div
                          className="flex gap-1.5"
                          role="group"
                          aria-label="Quick copies"
                        >
                          {COPY_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                updateItem(item.id, { copies: preset })
                              }
                              disabled={submitting}
                              aria-pressed={item.copies === preset}
                              className={`h-9 min-w-[2.5rem] rounded-full px-3 text-sm font-bold transition disabled:opacity-60 ${
                                item.copies === preset
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-700 active:bg-slate-200"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-semibold text-slate-700">
                        Page Layout
                      </p>
                      <div
                        className="flex rounded-xl bg-slate-100 p-1"
                        role="group"
                        aria-label={`Page layout for ${item.file.name}`}
                      >
                        {LAYOUT_OPTIONS.map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() =>
                              updateItem(item.id, { layout: option })
                            }
                            disabled={submitting}
                            aria-pressed={item.layout === option}
                            className={`flex-1 rounded-lg px-1 py-2 text-sm font-bold transition disabled:opacity-60 ${
                              item.layout === option
                                ? "bg-emerald-600 text-white shadow-sm"
                                : "text-slate-600 active:bg-slate-200"
                            }`}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        1/1 Full · 1/4 Four-on-1 · 1/8 Eight-on-1
                      </p>
                    </div>

                    {isPdf(item.file) && (
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={item.pdfPassword}
                          onChange={(e) =>
                            updateItem(item.id, { pdfPassword: e.target.value })
                          }
                          disabled={submitting}
                          maxLength={60}
                          autoComplete="off"
                          placeholder="PDF Password (if locked, e.g. Aadhaar)"
                          aria-label={`PDF password for ${item.file.name}`}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 disabled:opacity-60"
                        />
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </section>
          )}

          <section className="mt-5 px-4">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              maxLength={60}
              placeholder="Your Name (optional)"
              autoComplete="name"
              aria-label="Your name (optional)"
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
            />
          </section>

          {submitError && (
            <div className="mx-4 mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 backdrop-blur">
            <div className="mx-auto max-w-md sm:max-w-xl">
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-4 text-base font-bold text-white shadow-lg shadow-emerald-600/20 transition active:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    {progress || "Sending…"}
                  </>
                ) : (
                  <>
                    <Send className="h-5 w-5" />
                    Send to Counter
                    {items.length > 0 ? ` (${items.length})` : ""}
                  </>
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
