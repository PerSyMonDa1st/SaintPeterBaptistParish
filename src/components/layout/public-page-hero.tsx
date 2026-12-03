"use client";

import Image from "next/image";
import React from "react";
import { ProgressiveBlur, TextEffect } from "@/components/motion-primitives";

export function PublicPageHero({
  title,
  description,
  eyebrow,
  image = "/images/hero-sanctuary.jpg",
  imageAlt = "San Pedro Bautista Parish sanctuary interior",
  children,
}: {
  title: string;
  description: string;
  eyebrow?: string;
  image?: string;
  imageAlt?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative flex min-h-[260px] w-full items-end overflow-hidden border-b border-chiseled bg-ink text-walnut-ink sm:min-h-[300px]">
      {image && (
        <Image
          src={image}
          alt={imageAlt}
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-70"
        />
      )}

      <div aria-hidden="true" className="hero-editorial-scrim pointer-events-none absolute inset-0 z-[1]" />
      <ProgressiveBlur
        direction="bottom"
        blurLayers={4}
        blurIntensity={0.35}
        className="absolute inset-x-0 bottom-0 z-[2] h-28"
      />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-12 pt-16 sm:px-8 sm:pb-16 sm:pt-20">
        <div className="max-w-3xl">
          {eyebrow && (
            <p className="mb-2.5 font-serif text-base italic text-walnut-arch">
              {eyebrow}
            </p>
          )}
          <TextEffect
            key={title}
            as="h1"
            per="line"
            preset="fade-in-blur"
            delay={0.04}
            className="font-serif text-3xl font-normal leading-[1.06] tracking-[-0.025em] text-walnut-ink sm:text-5xl"
          >
            {title}
          </TextEffect>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-walnut-body/92 sm:text-base">
            {description}
          </p>
        </div>
        {children && <div className="mt-7">{children}</div>}
      </div>
    </section>
  );
}
