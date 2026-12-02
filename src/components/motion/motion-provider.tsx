"use client";

import { MotionConfig } from "motion/react";
import React from "react";

export function MotionProvider({
  children,
}: {
  children: React.ReactNode;
  smoothScroll?: boolean;
}) {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </MotionConfig>
  );
}
