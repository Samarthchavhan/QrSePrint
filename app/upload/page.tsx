"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Crop,
  FileText,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  Printer,
  Trash2,
  Upload,
} from "lucide-react";
import { supabase, PRINT_FILES_BUCKET } from "@/lib/supabase";
import type { PrintOrderFile } from "@/lib/supabase";
import ImageCropModal from "@/components/ImageCropModal";

type ColorOption = "B&W" | "Color";
type SidesOption = "Single" | "Double";

type FileItem = {
  id: string;
  file: File;
  previewUrl: string | null;
  isImage: boolean;
  copies: string;
  color: ColorOption;
  sides: SidesOption;
  edited: boolean;
};

type UploadedFileRecord = PrintOrderFile & {
  copies: number;
  color: ColorOption;
  sides: SidesOption;
};

type Confirmation = {
  code: string;
  fileCount: number;
  customerName: string;
};

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_COPIES = 99;

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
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

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseCopies(value: string): number {
  const n = parseInt(value, 10);
  if (Number.isNaN(n) || n < 1) return 1;
  return Math.min(n, MAX_COPIES);
}

function generateOrderCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: T[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-slate-100 p-1">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
            value === opt
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-500 active:bg-slate-200"
          }`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

export default function UploadPage() {
  const [items, setItems] = useState<FileItem[]>([]);
  const [customerName, setCustomerName] = useState<string>("");
  const [errors, setErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [progress, setProgress] = useState<string>("");
  const [cropTargetId, setCropTargetId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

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

  const cropTarget = items.find((it) => it.id === cropTargetId) ?? null;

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
      if (file.size > MAX_FILE_SIZE) {
        newErrors.push(
          `"${file.name}" is ${formatSize(file.size)}. Maximum is 25 MB per file.`
        );
        return;
      }
      if (file.size === 0) {
        newErrors.push(`"${file.name}" is empty.`);
        return;
      }
      const isImage = mime !== "application/pdf";
      accepted.push({
        id: makeId(),
        file,
        previewUrl: isImage ? URL.createObjectURL(file) : null,
        isImage,
        copies: "1",
        color: "B&W",
        sides: "Single",
        edited: false,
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

  const stepCopies = (id: string, delta: number) => {
    const target = items.find((it) => it.id === id);
    if (!target) return;
    const next = Math.min(
      MAX_COPIES,
      Math.max(1, parseCopies(target.copies) + delta)
    );
    updateItem(id, { copies: String(next) });
  };

  const handleCropSave = (editedFile: File) => {
    if (!cropTarget) return;
    if (editedFile.size > MAX_FILE_SIZE) {
      setErrors([
        `The edited version of "${editedFile.name}" is larger than 25 MB. Try cropping more tightly.`,
      ]);
      setCropTargetId(null);
      return;
    }
    if (cropTarget.previewUrl) URL.revokeObjectURL(cropTarget.previewUrl);
    updateItem(cropTarget.id, {
      file: editedFile,
      previewUrl: URL.createObjectURL(editedFile),
      edited: true,
    });
    setErrors([]);
    setCropTargetId(null);
  };

  const resetAll = () => {
    items.forEach((it) => {
      if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    });
    setItems([]);
    setCustomerName("");
    setErrors([]);
    setSubmitError(null);
    setConfirmation(null);
    setCopied(false);
  };

  const handleCopyCode = async () => {
    if (!confirmation) return;
    try {
      await navigator.clipboard.writeText(confirmation.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmit = async () => {
    if (items.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setErrors([]);

    const folder = makeId();
    const uploadedPaths: string[] = [];

    try {
      const records: UploadedFileRecord[] = [];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        setProgress(`Uploading file ${i + 1} of ${items.length}…`);

        const mime = resolveMime(item.file) ?? "application/octet-stream";
        const path = `${folder}/${i + 1}-${safeName(item.file.name)}`;

        const { error: uploadError } = await supabase.storage
          .from(PRINT_FILES_BUCKET)
          .upload(path, item.file, {
            contentType: mime,
            cacheControl: "3600",
            upsert: false,
          });

        if (uploadError) {
          throw new Error(
            `Could not upload "${item.file.name}": ${uploadError.message}`
          );
        }
        uploadedPaths.push(path);

        const { data: urlData } = supabase.storage
          .from(PRINT_FILES_BUCKET)
          .getPublicUrl(path);

        records.push({
          name: item.file.name,
          path,
          url: urlData.publicUrl,
          size: item.file.size,
          type: mime,
          copies: parseCopies(item.copies),
          color: item.color,
          sides: item.sides,
        });
      }

      setProgress("Creating your order…");

      const finalName = customerName.trim() || "Guest";
      let orderCode: string | null = null;

      for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = generateOrderCode();
        const { error: insertError } = await supabase
          .from("print_orders")
          .insert({
            order_code: candidate,
            customer_name: finalName,
            files: records,
            status: "pending",
          });

        if (!insertError) {
          orderCode = candidate;
          break;
        }
        if (insertError.code !== "23505") {
          throw new Error(`Could not save your order: ${insertError.message}`);
        }
      }

      if (!orderCode) {
        throw new Error(
          "Could not generate a unique order code. Please try again."
        );
      }

      setConfirmation({
        code: orderCode,
        fileCount: records.length,
        customerName: finalName,
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      if (uploadedPaths.length > 0) {
        try {
          await supabase.storage.from(PRINT_FILES_BUCKET).remove(uploadedPaths);
        } catch {
          // best-effort cleanup
        }
      }
      setSubmitError(
        e instanceof Error ? e.message : "Something went wrong. Please try again."
      );
    } finally {
      setSubmitting(false);
      setProgress("");
    }
  };

  const totalSize = items.reduce((sum, it) => sum + it.file.size, 0);

  return (
    <main className="mx-auto min-h-screen w-full max-w-md bg-slate-50 pb-32 sm:max-w-xl">
      <header className="bg-white px-5 pb-5 pt-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Printer className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            QRsePrint
          </h1>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          Upload files to print at counter — no WhatsApp needed
        </p>
      </header>

      {confirmation ? (
        <section className="px-4 pt-6">
          <div className="rounded-3xl bg-white p-6 text-center shadow-lg ring-1 ring-emerald-100">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              Sent to Print Queue!
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Tell this Order Code to the shopkeeper
            </p>

            <div className="mt-6 rounded-2xl bg-emerald-600 px-4 py-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-100">
                Your Order Code
              </p>
              <p className="mt-2 text-7xl font-black tracking-[0.2em] text-white">
                {confirmation.code}
              </p>
            </div>

            <button
              type="button"
              onClick={handleCopyCode}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 active:bg-slate-200"
            >
              {copied ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? "Copied!" : "Copy code"}
            </button>

            <p className="mt-5 text-sm text-slate-500">
              {confirmation.fileCount}{" "}
              {confirmation.fileCount === 1 ? "file" : "files"} for{" "}
              <span className="font-semibold text-slate-700">
                {confirmation.customerName}
              </span>
            </p>

            <button
              type="button"
              onClick={resetAll}
              className="mt-6 w-full rounded-2xl border border-slate-200 bg-white py-3.5 text-base font-semibold text-slate-800 active:bg-slate-50"
            >
              Start a New Order
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="px-4 pt-5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
              id="file-picker"
            />
            <label
              htmlFor="file-picker"
              className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed border-emerald-300 bg-white px-4 py-8 text-center active:bg-emerald-50"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <Upload className="h-6 w-6" />
              </div>
              <p className="mt-3 text-base font-semibold text-slate-900">
                Tap to choose files
              </p>
              <p className="mt-1 text-xs text-slate-500">
                PDF, JPG or PNG · up to 25 MB each
              </p>
            </label>

            {errors.length > 0 && (
              <div className="mt-3 space-y-1 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {errors.map((err, idx) => (
                  <p key={idx} className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{err}</span>
                  </p>
                ))}
              </div>
            )}
          </section>

          {items.length > 0 && (
            <section className="mt-5 space-y-4 px-4">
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
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                      {item.isImage && item.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <FileText className="h-7 w-7 text-red-500" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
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
                        {item.edited && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Edited
                          </span>
                        )}
                      </p>
                      {item.isImage && (
                        <button
                          type="button"
                          onClick={() => setCropTargetId(item.id)}
                          disabled={submitting}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 active:bg-emerald-100 disabled:opacity-50"
                        >
                          <Crop className="h-3.5 w-3.5" />
                          Adjust / Crop
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      disabled={submitting}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 active:bg-red-50 active:text-red-500 disabled:opacity-50"
                      aria-label={`Remove ${item.file.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-slate-700">
                        Copies
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => stepCopies(item.id, -1)}
                          className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 active:bg-slate-200"
                          aria-label="Decrease copies"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={item.copies}
                          onChange={(e) =>
                            updateItem(item.id, {
                              copies: e.target.value.replace(/[^0-9]/g, "").slice(0, 2),
                            })
                          }
                          onBlur={() =>
                            updateItem(item.id, {
                              copies: String(parseCopies(item.copies)),
                            })
                          }
                          className="h-10 w-14 rounded-xl border border-slate-200 bg-white text-center text-base font-bold text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
                          aria-label="Number of copies"
                        />
                        <button
                          type="button"
                          onClick={() => stepCopies(item.id, 1)}
                          className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 active:bg-slate-200"
                          aria-label="Increase copies"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <p className="mb-1.5 text-sm font-medium text-slate-700">
                        Color
                      </p>
                      <Segmented<ColorOption>
                        value={item.color}
                        options={["B&W", "Color"]}
                        onChange={(color) => updateItem(item.id, { color })}
                      />
                    </div>

                    <div>
                      <p className="mb-1.5 text-sm font-medium text-slate-700">
                        Sides
                      </p>
                      <Segmented<SidesOption>
                        value={item.sides}
                        options={["Single", "Double"]}
                        onChange={(sides) => updateItem(item.id, { sides })}
                      />
                    </div>
                  </div>
                </article>
              ))}
            </section>
          )}

          {items.length > 0 && (
            <section className="mt-5 px-4">
              <label
                htmlFor="customer-name"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Your name <span className="text-slate-400">(optional)</span>
              </label>
              <input
                id="customer-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                maxLength={60}
                placeholder="e.g. Rahul"
                autoComplete="name"
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
              />
            </section>
          )}

          {submitError && (
            <div className="mx-4 mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 backdrop-blur">
            <div className="mx-auto max-w-md sm:max-w-xl">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={items.length === 0 || submitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-4 text-base font-bold text-white shadow-lg shadow-emerald-600/20 transition active:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    {progress || "Sending…"}
                  </>
                ) : (
                  <>
                    <Printer className="h-5 w-5" />
                    Send to Print Queue
                    {items.length > 0 ? ` (${items.length})` : ""}
                  </>
                )}
              </button>
            </div>
          </div>
        </>
      )}

      {cropTarget && (
        <ImageCropModal
          file={cropTarget.file}
          onCancel={() => setCropTargetId(null)}
          onSave={handleCropSave}
        />
      )}
    </main>
  );
}