"use client";

import { useCallback, useEffect, useState } from "react";
import Cropper from "react-easy-crop";
import type { Area, Point } from "react-easy-crop";
import { Check, Loader2, RotateCw, X } from "lucide-react";

type AspectMode = "free" | "a4-portrait" | "a4-landscape";

type ImageCropModalProps = {
  file: File;
  onCancel: () => void;
  onSave: (editedFile: File) => void;
};

const MAX_DIMENSION = 4096;
const A4_PORTRAIT = 210 / 297;
const A4_LANDSCAPE = 297 / 210;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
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

async function renderCroppedBlob(
  src: string,
  area: Area,
  rotation: number,
  mime: "image/png" | "image/jpeg"
): Promise<Blob> {
  const image = await loadImage(src);
  const rad = (rotation * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));

  const fullWidth = image.naturalWidth * cos + image.naturalHeight * sin;
  const fullHeight = image.naturalWidth * sin + image.naturalHeight * cos;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(fullWidth, fullHeight));

  const rotatedCanvas = document.createElement("canvas");
  rotatedCanvas.width = Math.max(1, Math.round(fullWidth * scale));
  rotatedCanvas.height = Math.max(1, Math.round(fullHeight * scale));
  const rotatedCtx = rotatedCanvas.getContext("2d");
  if (!rotatedCtx) throw new Error("Canvas is not supported on this device.");

  if (mime === "image/jpeg") {
    rotatedCtx.fillStyle = "#ffffff";
    rotatedCtx.fillRect(0, 0, rotatedCanvas.width, rotatedCanvas.height);
  }

  rotatedCtx.translate(rotatedCanvas.width / 2, rotatedCanvas.height / 2);
  rotatedCtx.rotate(rad);
  rotatedCtx.scale(scale, scale);
  rotatedCtx.drawImage(
    image,
    -image.naturalWidth / 2,
    -image.naturalHeight / 2
  );

  const sx = Math.min(
    Math.max(0, Math.round(area.x * scale)),
    rotatedCanvas.width - 1
  );
  const sy = Math.min(
    Math.max(0, Math.round(area.y * scale)),
    rotatedCanvas.height - 1
  );
  const sw = Math.max(
    1,
    Math.min(Math.round(area.width * scale), rotatedCanvas.width - sx)
  );
  const sh = Math.max(
    1,
    Math.min(Math.round(area.height * scale), rotatedCanvas.height - sy)
  );

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = sw;
  outputCanvas.height = sh;
  const outputCtx = outputCanvas.getContext("2d");
  if (!outputCtx) throw new Error("Canvas is not supported on this device.");

  outputCtx.drawImage(rotatedCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  return new Promise<Blob>((resolve, reject) => {
    outputCanvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not export the edited image."));
      },
      mime,
      0.92
    );
  });
}

export default function ImageCropModal({
  file,
  onCancel,
  onSave,
}: ImageCropModalProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [aspectMode, setAspectMode] = useState<AspectMode>("free");
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    let cancelled = false;
    loadImage(url)
      .then((img) => {
        if (!cancelled) {
          setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this image.");
      });
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const isSideways = rotation % 180 !== 0;

  let aspect = A4_PORTRAIT;
  if (aspectMode === "a4-landscape") {
    aspect = A4_LANDSCAPE;
  } else if (aspectMode === "free" && naturalSize) {
    aspect = isSideways
      ? naturalSize.height / naturalSize.width
      : naturalSize.width / naturalSize.height;
  }

  const handleCropComplete = useCallback((_: Area, areaPixels: Area) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleAspectChange = (mode: AspectMode) => {
    setAspectMode(mode);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleSave = async () => {
    if (!src || !croppedAreaPixels || saving) return;
    setSaving(true);
    setError(null);
    try {
      const mime = resolveOutputMime(file);
      const blob = await renderCroppedBlob(
        src,
        croppedAreaPixels,
        rotation,
        mime
      );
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

  const aspectButtons: { id: AspectMode; label: string }[] = [
    { id: "free", label: "Free" },
    { id: "a4-portrait", label: "A4 Portrait" },
    { id: "a4-landscape", label: "A4 Landscape" },
  ];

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
          disabled={saving || !croppedAreaPixels}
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

      <div className="relative flex-1 bg-neutral-900">
        {src && naturalSize ? (
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            aspect={aspect}
            minZoom={1}
            maxZoom={4}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={handleCropComplete}
            showGrid
          />
        ) : (
          <div className="flex h-full items-center justify-center text-white/70">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        )}
      </div>

      <div className="space-y-4 bg-neutral-950 px-4 pb-6 pt-4 text-white">
        {error && (
          <p className="rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        )}

        <div className="flex items-center gap-3">
          <span className="w-12 text-xs font-medium text-white/60">Zoom</span>
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="h-2 w-full cursor-pointer accent-emerald-500"
            aria-label="Zoom"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRotate}
            className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold active:bg-white/20"
          >
            <RotateCw className="h-4 w-4" />
            Rotate 90°
          </button>
          <div className="flex flex-1 rounded-xl bg-white/10 p-1">
            {aspectButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleAspectChange(btn.id)}
                className={`flex-1 rounded-lg px-1 py-2 text-xs font-semibold transition ${
                  aspectMode === btn.id
                    ? "bg-white text-black"
                    : "text-white/80 active:bg-white/10"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}