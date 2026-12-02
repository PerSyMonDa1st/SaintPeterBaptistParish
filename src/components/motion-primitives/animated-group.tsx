"use client";

import { motion, type Variants } from "motion/react";
import React from "react";

export type PresetType =
  | "fade"
  | "slide"
  | "scale"
  | "blur"
  | "blur-slide";

export type AnimatedGroupProps = {
  children: React.ReactNode;
  className?: string;
  itemClassName?: string;
  variants?: {
    container?: Variants;
    item?: Variants;
  };
  preset?: PresetType;
  as?: "div" | "ul" | "ol" | "section";
  asChild?: "div" | "li" | "span";
  viewportOnce?: boolean;
};

const defaultContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const presetItemVariants: Record<PresetType, Variants> = {
  fade: {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
    },
  },
  slide: {
    hidden: { opacity: 0, y: 18 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
    },
  },
  scale: {
    hidden: { opacity: 0, scale: 0.94 },
    visible: {
      opacity: 1,
      scale: 1,
      transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
    },
  },
  blur: {
    hidden: { opacity: 0, filter: "blur(6px)" },
    visible: {
      opacity: 1,
      filter: "blur(0px)",
      transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
    },
  },
  "blur-slide": {
    hidden: { opacity: 0, y: 18, filter: "blur(6px)" },
    visible: {
      opacity: 1,
      y: 0,
      filter: "blur(0px)",
      transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
    },
  },
};

export function AnimatedGroup({
  children,
  className,
  itemClassName,
  variants,
  preset = "blur-slide",
  as = "div",
  asChild = "div",
  viewportOnce = true,
}: AnimatedGroupProps) {
  const containerVariants = variants?.container ?? defaultContainerVariants;
  const itemVariants = variants?.item ?? presetItemVariants[preset];

  const MotionContainer = motion[as] as typeof motion.div;
  const MotionChild = motion[asChild] as typeof motion.div;

  return (
    <MotionContainer
      initial="hidden"
      whileInView="visible"
      viewport={{ once: viewportOnce, margin: "0px 0px -48px 0px" }}
      variants={containerVariants}
      className={className}
    >
      {React.Children.map(children, (child, index) => (
        <MotionChild key={index} variants={itemVariants} className={itemClassName}>
          {child}
        </MotionChild>
      ))}
    </MotionContainer>
  );
}
