"use client";

import { motion, useMotionValue, useReducedMotion, useSpring, type SpringOptions } from "motion/react";
import React, { useRef } from "react";

const SPRING_CONFIG: SpringOptions = { stiffness: 360, damping: 26, mass: 0.2 };

export type MagneticProps = {
  children: React.ReactNode;
  intensity?: number;
  range?: number;
  springOptions?: SpringOptions;
  className?: string;
};

export function Magnetic({
  children,
  intensity = 0.14,
  range = 90,
  springOptions = SPRING_CONFIG,
  className,
}: MagneticProps) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const springX = useSpring(x, springOptions);
  const springY = useSpring(y, springOptions);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReduced || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const distanceX = e.clientX - centerX;
    const distanceY = e.clientY - centerY;
    const absoluteDistance = Math.hypot(distanceX, distanceY);

    if (absoluteDistance <= range) {
      const scale = 1 - absoluteDistance / range;
      x.set(distanceX * intensity * scale);
      y.set(distanceY * intensity * scale);
    } else {
      x.set(0);
      y.set(0);
    }
  };

  const handleMouseLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={prefersReduced ? undefined : handleMouseMove}
      onMouseLeave={prefersReduced ? undefined : handleMouseLeave}
      style={prefersReduced ? undefined : { x: springX, y: springY }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
