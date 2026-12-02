"use client";

import { AnimatePresence, motion, type Transition } from "motion/react";
import React, { Children, cloneElement, useEffect, useId, useState } from "react";
import { cn } from "@/lib/utils";

export type AnimatedBackgroundProps = {
  children:
    | React.ReactElement<{ "data-id": string; className?: string }>[]
    | React.ReactElement<{ "data-id": string; className?: string }>;
  defaultValue?: string;
  value?: string;
  onValueChange?: (newActiveId: string | null) => void;
  className?: string;
  transition?: Transition;
  enableHover?: boolean;
};

export function AnimatedBackground({
  children,
  defaultValue,
  value,
  onValueChange,
  className,
  transition = { type: "spring", bounce: 0.16, duration: 0.38 },
  enableHover = false,
}: AnimatedBackgroundProps) {
  const [internalActiveId, setInternalActiveId] = useState<string | null>(
    value ?? defaultValue ?? null
  );
  const uniqueId = useId();

  const activeId = value !== undefined ? value : internalActiveId;

  const handleSetActiveId = (id: string | null) => {
    if (value === undefined) {
      setInternalActiveId(id);
    }
    onValueChange?.(id);
  };

  useEffect(() => {
    if (value !== undefined) {
      setInternalActiveId(value);
    } else if (defaultValue !== undefined) {
      setInternalActiveId(defaultValue);
    }
  }, [value, defaultValue]);

  return Children.map(children, (child, index) => {
    const id = child.props["data-id"];

    const interactionProps = enableHover
      ? {
          onMouseEnter: () => handleSetActiveId(id),
          onMouseLeave: () => handleSetActiveId(defaultValue ?? null),
        }
      : {
          onClick: () => handleSetActiveId(id),
        };

    const existingChild = child as React.ReactElement<
      React.HTMLAttributes<HTMLElement> & { "data-id": string; "data-checked"?: string }
    >;

    return cloneElement(
      existingChild,
      {
        key: index,
        className: cn("relative inline-flex items-center justify-center", existingChild.props.className),
        "data-checked": activeId === id ? "true" : "false",
        ...interactionProps,
        onClick: (e: React.MouseEvent<HTMLElement>) => {
          existingChild.props.onClick?.(e);
          if (!enableHover) {
            handleSetActiveId(id);
          }
        },
      },
      <>
        <AnimatePresence initial={false}>
          {activeId === id && (
            <motion.div
              layoutId={`background-${uniqueId}`}
              className={cn("pointer-events-none absolute inset-0", className)}
              transition={transition}
              initial={{ opacity: defaultValue || value ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
          )}
        </AnimatePresence>
        <span className="relative z-10 inline-flex items-center gap-1.5">
          {existingChild.props.children}
        </span>
      </>
    );
  });
}
