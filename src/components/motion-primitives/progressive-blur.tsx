"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import React from "react";
import { cn } from "@/lib/utils";

export const GRADIENT_ANGLES = {
  top: 0,
  right: 90,
  bottom: 180,
  left: 270,
};

export type ProgressiveBlurProps = {
  direction?: keyof typeof GRADIENT_ANGLES;
  blurLayers?: number;
  className?: string;
  blurIntensity?: number;
} & HTMLMotionProps<"div">;

export function ProgressiveBlur({
  direction = "bottom",
  blurLayers = 2,
  className,
  blurIntensity = 0.35,
  ...props
}: ProgressiveBlurProps) {
  const layers = Math.min(Math.max(blurLayers, 1), 2);
  const angle = GRADIENT_ANGLES[direction];
  const blurPx = Math.max(1.5, layers * blurIntensity * 2.2);
  const maskGradient = `linear-gradient(${angle}deg, transparent 0%, rgba(0, 0, 0, 0.55) 55%, black 100%)`;

  return (
    <div className={cn("pointer-events-none relative", className)} aria-hidden="true">
      <motion.div
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{
          maskImage: maskGradient,
          WebkitMaskImage: maskGradient,
          backdropFilter: `blur(${blurPx}px)`,
          WebkitBackdropFilter: `blur(${blurPx}px)`,
          transform: "translateZ(0)",
        }}
        {...props}
      />
    </div>
  );
}
