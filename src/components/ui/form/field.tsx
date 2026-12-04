import { AlertCircle } from "lucide-react";
import React from "react";
import { cn } from "@/lib/utils";

export function getFieldDescribedBy(
  id: string | undefined,
  error?: string | null,
  hint?: string
): string | undefined {
  if (!id) return undefined;
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export interface FormFieldProps {
  id?: string;
  label: string;
  required?: boolean;
  optionalLabel?: string;
  hint?: string;
  error?: string | null;
  charCount?: { current: number; max: number };
  className?: string;
  children: React.ReactNode;
}

export function FormField({
  id,
  label,
  required = false,
  optionalLabel,
  hint,
  error,
  charCount,
  className,
  children,
}: FormFieldProps) {
  const overLimit = Boolean(charCount && charCount.current > charCount.max);

  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-semibold text-ink-secondary">
          <span>{label}</span>
          {required && (
            <span className="ml-0.5 text-crimson" aria-hidden="true">
              *
            </span>
          )}
          {!required && optionalLabel && (
            <span className="ml-1.5 font-normal text-muted-stone">({optionalLabel})</span>
          )}
        </label>
        {charCount && (
          <span
            className={cn(
              "tabular-nums shrink-0 text-[11px]",
              overLimit ? "font-semibold text-crimson-deep" : "text-muted-stone"
            )}
          >
            {charCount.current}/{charCount.max}
          </span>
        )}
      </div>

      {children}

      {error ? (
        <p
          id={id ? `${id}-error` : undefined}
          role="alert"
          className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-crimson-deep"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p
          id={id ? `${id}-hint` : undefined}
          className="mt-1.5 text-xs leading-relaxed text-muted-stone"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}
