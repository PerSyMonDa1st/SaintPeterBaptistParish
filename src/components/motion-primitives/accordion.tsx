"use client";

import {
  AnimatePresence,
  motion,
  MotionConfig,
  type Transition,
  type Variant,
} from "motion/react";
import React, { createContext, useContext, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type AccordionContextType = {
  expandedValue: React.Key | null;
  toggleItem: (value: React.Key) => void;
  variants?: { expanded: Variant; collapsed: Variant };
};

const AccordionContext = createContext<AccordionContextType | undefined>(undefined);

function useAccordion() {
  const context = useContext(AccordionContext);
  if (!context) {
    throw new Error("useAccordion must be used within an AccordionProvider");
  }
  return context;
}

export type AccordionProps = {
  children: ReactNode;
  className?: string;
  transition?: Transition;
  variants?: { expanded: Variant; collapsed: Variant };
  expandedValue?: React.Key | null;
  defaultValue?: React.Key | null;
  onValueChange?: (value: React.Key | null) => void;
};

export function Accordion({
  children,
  className,
  transition = { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
  variants,
  expandedValue: externalExpandedValue,
  defaultValue = null,
  onValueChange,
}: AccordionProps) {
  const [internalExpandedValue, setInternalExpandedValue] = useState<React.Key | null>(
    defaultValue
  );

  const expandedValue =
    externalExpandedValue !== undefined ? externalExpandedValue : internalExpandedValue;

  const toggleItem = (value: React.Key) => {
    const newValue = expandedValue === value ? null : value;
    if (onValueChange) {
      onValueChange(newValue);
    } else {
      setInternalExpandedValue(newValue);
    }
  };

  return (
    <MotionConfig transition={transition}>
      <div className={cn("relative", className)} aria-orientation="vertical">
        <AccordionContext.Provider value={{ expandedValue, toggleItem, variants }}>
          {children}
        </AccordionContext.Provider>
      </div>
    </MotionConfig>
  );
}

const AccordionItemContext = createContext<{ value: React.Key; isExpanded: boolean } | undefined>(
  undefined
);

export type AccordionItemProps = {
  value: React.Key;
  children: ReactNode;
  className?: string;
};

export function AccordionItem({ value, children, className }: AccordionItemProps) {
  const { expandedValue } = useAccordion();
  const isExpanded = value === expandedValue;

  return (
    <AccordionItemContext.Provider value={{ value, isExpanded }}>
      <div
        className={cn("overflow-hidden", className)}
        {...(isExpanded ? { "data-expanded": "" } : { "data-closed": "" })}
      >
        {children}
      </div>
    </AccordionItemContext.Provider>
  );
}

export type AccordionTriggerProps = {
  children: ReactNode;
  className?: string;
};

export function AccordionTrigger({ children, className }: AccordionTriggerProps) {
  const { toggleItem } = useAccordion();
  const item = useContext(AccordionItemContext);
  if (!item) throw new Error("AccordionTrigger must be inside AccordionItem");

  return (
    <button
      onClick={() => toggleItem(item.value)}
      aria-expanded={item.isExpanded}
      type="button"
      className={cn("group flex w-full items-center justify-between text-left", className)}
      {...(item.isExpanded ? { "data-expanded": "" } : { "data-closed": "" })}
    >
      {children}
    </button>
  );
}

export type AccordionContentProps = {
  children: ReactNode;
  className?: string;
};

export function AccordionContent({ children, className }: AccordionContentProps) {
  const { variants } = useAccordion();
  const item = useContext(AccordionItemContext);
  if (!item) throw new Error("AccordionContent must be inside AccordionItem");

  const BASE_VARIANTS = {
    expanded: { height: "auto", opacity: 1 },
    collapsed: { height: 0, opacity: 0 },
  };

  const combinedVariants = {
    expanded: { ...BASE_VARIANTS.expanded, ...variants?.expanded },
    collapsed: { ...BASE_VARIANTS.collapsed, ...variants?.collapsed },
  };

  return (
    <AnimatePresence initial={false}>
      {item.isExpanded && (
        <motion.div
          initial="collapsed"
          animate="expanded"
          exit="collapsed"
          variants={combinedVariants}
          className={cn("overflow-hidden", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
