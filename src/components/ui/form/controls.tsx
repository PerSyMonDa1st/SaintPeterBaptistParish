"use client";

import { ChevronDown, Eye, EyeOff } from "lucide-react";
import React, { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

const CONTROL_SIZE_CLASSES = {
  md: "min-h-11 rounded-xl border px-4 py-2.5 text-sm",
  sm: "min-h-10 rounded-xl border px-3.5 py-2 text-sm",
} as const;

export type ControlSize = keyof typeof CONTROL_SIZE_CLASSES;

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  uiSize?: ControlSize;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
  wrapperClassName?: string;
  hideNumberSpinners?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    invalid = false,
    uiSize = "md",
    leftAdornment,
    rightAdornment,
    wrapperClassName,
    hideNumberSpinners = false,
    className,
    type,
    onWheel,
    ...props
  },
  ref
) {
  const handleWheel: React.WheelEventHandler<HTMLInputElement> = (e) => {
    if (type === "number") {
      e.currentTarget.blur();
    }
    onWheel?.(e);
  };

  const control = (
    <input
      ref={ref}
      type={type}
      aria-invalid={invalid ? "true" : undefined}
      onWheel={handleWheel}
      className={cn(
        "w-full placeholder:text-muted-stone/75 disabled:bg-travertine disabled:text-muted-stone",
        CONTROL_SIZE_CLASSES[uiSize],
        hideNumberSpinners && "no-number-spinners",
        leftAdornment && "pl-10",
        rightAdornment && "pr-11",
        className
      )}
      {...props}
    />
  );

  if (!leftAdornment && !rightAdornment) {
    return control;
  }

  return (
    <div className={cn("relative flex items-center", wrapperClassName)}>
      {leftAdornment && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 flex items-center text-sm font-semibold text-muted-stone"
        >
          {leftAdornment}
        </span>
      )}
      {control}
      {rightAdornment && (
        <span className="absolute right-2.5 flex items-center">{rightAdornment}</span>
      )}
    </div>
  );
});

export interface PasswordInputProps extends Omit<InputProps, "type" | "rightAdornment"> {
  showLabel?: string;
  hideLabel?: string;
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    { showLabel = "Show password", hideLabel = "Hide password", ...props },
    ref
  ) {
    const [visible, setVisible] = useState(false);

    return (
      <Input
        ref={ref}
        type={visible ? "text" : "password"}
        rightAdornment={
          <button
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? hideLabel : showLabel}
            aria-pressed={visible}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-stone transition-colors hover:bg-travertine hover:text-ink"
          >
            {visible ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        }
        {...props}
      />
    );
  }
);

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  uiSize?: ControlSize;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid = false, uiSize = "md", className, ...props },
  ref
) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid ? "true" : undefined}
      className={cn(
        "w-full resize-y placeholder:text-muted-stone/75 disabled:bg-travertine disabled:text-muted-stone",
        CONTROL_SIZE_CLASSES[uiSize],
        className
      )}
      {...props}
    />
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  uiSize?: ControlSize;
  loading?: boolean;
  wrapperClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    invalid = false,
    uiSize = "md",
    loading = false,
    wrapperClassName,
    className,
    children,
    ...props
  },
  ref
) {
  return (
    <div className={cn("relative", wrapperClassName)}>
      <select
        ref={ref}
        aria-invalid={invalid ? "true" : undefined}
        className={cn(
          "w-full cursor-pointer appearance-none pr-10 disabled:cursor-not-allowed disabled:bg-travertine disabled:text-muted-stone",
          CONTROL_SIZE_CLASSES[uiSize],
          className
        )}
        {...props}
      >
        {children}
      </select>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-stone"
      >
        {loading ? (
          <Spinner className="h-4 w-4 text-umber" />
        ) : (
          <ChevronDown className="h-4 w-4" />
        )}
      </span>
    </div>
  );
});

export interface CheckboxCardProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  description?: string;
  wrapperClassName?: string;
}

export const CheckboxCard = React.forwardRef<HTMLInputElement, CheckboxCardProps>(
  function CheckboxCard({ label, description, checked, wrapperClassName, className, ...props }, ref) {
    return (
      <label
        className={cn(
          "flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-xs transition-colors",
          checked
            ? "border-brass/50 bg-brass-wash/60 text-ink"
            : "border-parchment bg-limestone text-ink-secondary hover:border-chiseled",
          props.disabled && "cursor-not-allowed opacity-60",
          wrapperClassName
        )}
      >
        <input
          ref={ref}
          type="checkbox"
          checked={checked}
          className={cn("mt-0.5 h-6 w-6 shrink-0 rounded accent-umber sm:h-4 sm:w-4", className)}
          {...props}
        />
        <span className="min-w-0 space-y-0.5 leading-relaxed">
          <span className="block font-medium text-ink">{label}</span>
          {description && (
            <span className="block text-[11px] text-muted-stone">{description}</span>
          )}
        </span>
      </label>
    );
  }
);
