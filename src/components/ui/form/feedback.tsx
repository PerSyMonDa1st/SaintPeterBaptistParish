"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import React, { useEffect, useId } from "react";
import { cn } from "@/lib/utils";

export interface FormAlertProps {
  tone: "error" | "success" | "info";
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormAlert({ tone, title, children, className }: FormAlertProps) {
  const toneClasses =
    tone === "error"
      ? "border-crimson/30 bg-crimson-wash text-crimson-deep"
      : tone === "success"
        ? "border-olive/25 bg-olive-wash text-olive"
        : "border-brass/30 bg-brass-wash text-brass-deep";

  const Icon =
    tone === "error" ? AlertCircle : tone === "success" ? CheckCircle2 : Info;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm",
        toneClasses,
        className
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className="text-xs leading-relaxed sm:text-sm">{children}</div>
      </div>
    </div>
  );
}

export interface FormSectionProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormSection({
  title,
  description,
  children,
  className,
}: FormSectionProps) {
  return (
    <div
      className={cn(
        "space-y-4 rounded-2xl border border-parchment bg-limestone p-5",
        className
      )}
    >
      {(title || description) && (
        <div>
          {title && (
            <h3 className="text-xs font-semibold text-ink-secondary">{title}</h3>
          )}
          {description && (
            <p className="mt-1 text-xs leading-relaxed text-muted-stone">
              {description}
            </p>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

export interface FormModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  busy?: boolean;
  size?: "md" | "lg";
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function FormModal({
  open,
  title,
  subtitle,
  onClose,
  busy = false,
  size = "md",
  children,
  footer,
}: FormModalProps) {
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
      role="presentation"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "flex max-h-[calc(100vh-3rem)] w-full flex-col overflow-hidden rounded-3xl border border-chiseled bg-paper shadow-xl",
          size === "lg" ? "max-w-2xl" : "max-w-lg"
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-parchment px-6 py-5">
          <div className="min-w-0">
            <h2 id={titleId} className="font-serif text-xl font-normal text-ink">
              {title}
            </h2>
            {subtitle && (
              <p
                id={subtitleId}
                className="mt-1 text-xs leading-relaxed text-muted-stone"
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-chiseled bg-limestone text-muted-stone transition-colors hover:bg-travertine hover:text-ink disabled:opacity-60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2.5 border-t border-parchment bg-limestone/60 px-6 py-4">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
