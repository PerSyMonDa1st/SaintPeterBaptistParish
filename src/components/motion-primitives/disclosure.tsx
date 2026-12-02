"use client";

import {
  AnimatePresence,
  motion,
  MotionConfig,
  type Transition,
  type Variant,
} from "motion/react";
import React, { createContext, useContext, useId, useState } from "react";
import { cn } from "@/lib/utils";

type DisclosureContextType = {
  open: boolean;
  toggle: () => void;
  contentId: string;
  variants?: { expanded: Variant; collapsed: Variant };
};

const DisclosureContext = createContext<DisclosureContextType | undefined>(undefined);

function useDisclosure() {
  const ctx = useContext(DisclosureContext);
  if (!ctx) throw new Error("Disclosure subcomponents must be used within Disclosure");
  return ctx;
}

export function Disclosure({
  open: openProp,
  onOpenChange,
  children,
  className,
  transition = { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
  variants,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
  className?: string;
  transition?: Transition;
  variants?: { expanded: Variant; collapsed: Variant };
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const contentId = useId();
  const open = openProp !== undefined ? openProp : internalOpen;

  const toggle = () => {
    const next = !open;
    if (openProp === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <MotionConfig transition={transition}>
      <div className={className}>
        <DisclosureContext.Provider value={{ open, toggle, contentId, variants }}>
          {children}
        </DisclosureContext.Provider>
      </div>
    </MotionConfig>
  );
}

export function DisclosureTrigger({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { toggle, open, contentId } = useDisclosure();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-controls={contentId}
      className={className}
    >
      {children}
    </button>
  );
}

export function DisclosureContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { open, contentId, variants } = useDisclosure();

  const BASE_VARIANTS = {
    expanded: { height: "auto", opacity: 1 },
    collapsed: { height: 0, opacity: 0 },
  };

  const combinedVariants = {
    expanded: { ...BASE_VARIANTS.expanded, ...variants?.expanded },
    collapsed: { ...BASE_VARIANTS.collapsed, ...variants?.collapsed },
  };

  return (
    <div id={contentId} className={cn("overflow-hidden", className)}>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial="collapsed"
            animate="expanded"
            exit="collapsed"
            variants={combinedVariants}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
