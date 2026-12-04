"use client";

import { FileText, Image as ImageIcon, Upload, X } from "lucide-react";
import React, { useRef, useState } from "react";
import { formatFileSize } from "@/lib/form-validation";
import { cn } from "@/lib/utils";

export interface FileDropzoneLabels {
  chooseFile: string;
  dragHint: string;
  acceptedFormats: string;
  replaceFile: string;
  removeFile: string;
}

const DEFAULT_LABELS: FileDropzoneLabels = {
  chooseFile: "Click to choose a file",
  dragHint: "or drag and drop here",
  acceptedFormats: "JPG, PNG, WebP, or PDF",
  replaceFile: "Replace",
  removeFile: "Remove file",
};

export interface FileDropzoneProps {
  id: string;
  accept: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  maxMb?: number;
  invalid?: boolean;
  disabled?: boolean;
  describedBy?: string;
  labels?: Partial<FileDropzoneLabels>;
  className?: string;
}

export function FileDropzone({
  id,
  accept,
  file,
  onFileChange,
  invalid = false,
  disabled = false,
  describedBy,
  labels,
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const mergedLabels: FileDropzoneLabels = {
    ...DEFAULT_LABELS,
    ...labels,
  };

  function handleClear() {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    onFileChange(null);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0] ?? null;
    if (dropped) {
      onFileChange(dropped);
    }
  }

  const isPdf =
    file &&
    (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));

  return (
    <div className={cn("min-w-0", className)}>
      {file ? (
        <>
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept={accept}
            disabled={disabled}
            aria-invalid={invalid ? "true" : undefined}
            aria-describedby={describedBy}
            onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
          <div
            className={cn(
              "flex items-center justify-between gap-3 rounded-2xl border bg-paper p-3.5 transition-colors",
              invalid ? "border-crimson bg-crimson-wash/35" : "border-chiseled"
            )}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-parchment bg-limestone text-umber">
                {isPdf ? (
                  <FileText className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">{file.name}</p>
                <p className="tabular-nums text-[11px] text-muted-stone">
                  {formatFileSize(file.size)}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                className="rounded-full border border-chiseled bg-limestone px-3 py-1.5 text-xs font-semibold text-umber transition-colors hover:border-brass hover:bg-travertine"
              >
                {mergedLabels.replaceFile}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={handleClear}
                aria-label={mergedLabels.removeFile}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-transparent text-muted-stone transition-colors hover:border-crimson/25 hover:bg-crimson-wash hover:text-crimson-deep"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-5 text-center transition-colors focus-within:border-brass focus-within:ring-2 focus-within:ring-brass/25",
            disabled && "cursor-not-allowed opacity-60",
            invalid
              ? "border-crimson bg-crimson-wash/35"
              : dragging
                ? "border-brass bg-brass-wash/60"
                : "border-chiseled bg-paper hover:border-brass/70 hover:bg-limestone/70"
          )}
        >
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept={accept}
            disabled={disabled}
            aria-invalid={invalid ? "true" : undefined}
            aria-describedby={describedBy}
            onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
            className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
          <span
            className={cn(
              "inline-flex h-9 w-9 items-center justify-center rounded-full border",
              invalid
                ? "border-crimson/30 bg-crimson-wash text-crimson-deep"
                : "border-chiseled bg-limestone text-umber"
            )}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="text-xs leading-relaxed">
            <span className="font-semibold text-umber underline decoration-brass underline-offset-4">
              {mergedLabels.chooseFile}
            </span>{" "}
            <span className="text-muted-stone">{mergedLabels.dragHint}</span>
          </div>
          <p className="text-[11px] text-muted-stone">{mergedLabels.acceptedFormats}</p>
        </div>
      )}
    </div>
  );
}
