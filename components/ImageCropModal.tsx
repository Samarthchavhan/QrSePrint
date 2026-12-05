"use client";

import { useEffect, useRef, useState } from "react";
import ReactCrop from "react-image-crop";
import type { Crop, PixelCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { Check, Loader2, RotateCw, Undo2, X } from "lucide-react";

type ImageCropModalProps = {
  file: File;
  onCancel: () => void;
  onSave: (editedFile: File) => void;
};

const MAX_DIMENSION = 4096;

const DEFAULT_CROP: Crop = {
  unit: "%",
  x: 5,
  y: 5,
  width: 90,
  height: 90,
};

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

export default function ImageCropModal({
  file,
  onCancel,
  onSave,
}: ImageCropModalProps) {
  const mime = resolveOutputMime(file);

  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [crop, setCrop] = useState<Crop | undefined>(undefined);
  const [completedCrop, setCompletedCrop] = useState<PixelCrop | null>(null);
  const [imageReady, setImageReady] = useState<boolean>(false);
  const [rotating, setRotating] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    let cancelled = false;
    setOriginalUrl(url);
    setSourceImage(null);
    setDisplayUrl(null);
    setRotation(0);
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
    const { width, height } = e.currentTarget;
    setCrop(DEFAULT_CROP);
    setCompletedCrop({
      unit: "px",
      x: width * 0.05,
      y: height * 0.05,
      width: width * 0.9,
      height: height * 0.9,
    });
    setImageReady(true);
  };

  const handleRotate = () => {
    if (rotating || saving) return;
    setError(null);
    setCrop(undefined);
    setCompletedCrop(null);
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

  const handleSave = async () => {
    const img = imgRef.current;
    if (!img || !imageReady || saving) return;
    setSaving(true);
    setError(null);
    try {
      const blob = await cropImage(img, completedCrop, mime);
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

  const busy = saving || rotating;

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
        <p className="text-sm font-semibold">Adjust / Crop</p>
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

      <div className="relative flex flex-1 items-center justify-center overflow-auto bg-neutral-900 p-3">
        {displayUrl ? (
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
              key={displayUrl}
              ref={imgRef}
              src={displayUrl}
              alt="Crop preview"
              onLoad={handleImageLoad}
              style={{
                display: "block",
                maxWidth: "100%",
                maxHeight: "calc(100vh - 230px)",
                objectFit: "contain",
              }}
            />
          </ReactCrop>
        ) : (
          <div className="flex h-full items-center justify-center text-white/70">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        )}

        {rotating && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <Loader2 className="h-7 w-7 animate-spin text-white" />
          </div>
        )}
      </div>

      <div className="space-y-3 bg-neutral-950 px-4 pb-6 pt-4 text-white">
        {error && (
          <p className="rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        )}

        <p className="text-center text-xs text-white/60">
          Drag the corners or edges of the box to crop. Drag inside the box to
          move it.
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
            onClick={handleResetCrop}
            disabled={busy || !imageReady}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-sm font-semibold active:bg-white/20 disabled:opacity-50"
          >
            <Undo2 className="h-4 w-4" />
            Reset Crop
          </button>
        </div>
      </div>
    </div>
  );
}