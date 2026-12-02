"use client";

import {
  motion,
  type MotionProps,
  type Transition,
  type Variant,
} from "motion/react";
import React from "react";
import { cn } from "@/lib/utils";

export type TransitionPanelProps = {
  children: React.ReactNode[];
  className?: string;
  transition?: Transition;
  activeIndex: number;
  variants?: { enter: Variant; center: Variant; exit: Variant };
} & MotionProps;

const defaultVariants = {
  enter: { opacity: 0, y: 4 },
  center: { opacity: 1, y: 0 },
  exit: { opacity: 0 },
};

export function TransitionPanel({
  children,
  className,
  transition = { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
  variants = defaultVariants,
  activeIndex,
  ...motionProps
}: TransitionPanelProps) {
  return (
    <div className={cn("relative", className)}>
      <motion.div
        key={activeIndex}
        variants={variants}
        transition={transition}
        initial="enter"
        animate="center"
        {...motionProps}
      >
        {children[activeIndex]}
      </motion.div>
    </div>
  );
}
