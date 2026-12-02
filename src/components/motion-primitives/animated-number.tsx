"use client";

import { motion, useSpring, useTransform, type SpringOptions } from "motion/react";
import React, { useEffect } from "react";
import { cn } from "@/lib/utils";

export type AnimatedNumberProps = {
  value: number;
  className?: string;
  springOptions?: SpringOptions;
  format?: (val: number) => string;
};

export function AnimatedNumber({
  value,
  className,
  springOptions = { bounce: 0, duration: 220 },
  format = (v) => Math.round(v).toLocaleString("en-PH"),
}: AnimatedNumberProps) {
  const spring = useSpring(value, springOptions);
  const display = useTransform(spring, (current) => format(current));

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  return <motion.span className={cn("tabular-nums", className)}>{display}</motion.span>;
}
