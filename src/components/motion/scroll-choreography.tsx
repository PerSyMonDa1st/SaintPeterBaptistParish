"use client";

import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";

export function ScrollProgressBar() {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("js");

    let raf = 0;
    const update = () => {
      raf = 0;
      const el = barRef.current;
      if (!el) return;
      const doc = document.documentElement;
      const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / scrollable));
      el.style.transform = `scaleX(${progress})`;
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] bg-transparent"
    >
      <div
        ref={barRef}
        className="h-full origin-left bg-gradient-to-r from-umber via-brass to-brass-soft will-change-transform"
        style={{ transform: "scaleX(0)" }}
      />
    </div>
  );
}

export function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add("js");
    const el = ref.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setVisible(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.95) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`scrolltide-reveal ${visible ? "is-visible" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

export function ParallaxLayer({
  children,
  speed = 0.14,
  className = "",
}: {
  children: React.ReactNode;
  speed?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const y = Math.min(480, window.scrollY);
      el.style.transform = `translate3d(0, ${(y * speed).toFixed(1)}px, 0)`;
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [speed]);

  return (
    <div ref={ref} className={`will-change-transform ${className}`}>
      {children}
    </div>
  );
}

export function MarqueeRibbon({ items }: { items: readonly string[] }) {
  const [paused, setPaused] = useState(false);

  return (
    <section
      aria-label="Parish ministries and services"
      className="sanctuary-marquee relative overflow-hidden border-y border-chiseled bg-travertine py-4"
      data-paused={paused ? "true" : undefined}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-5 sm:px-8">
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="sanctuary-marquee-track items-center gap-10">
            {[...items, ...items].map((item, idx) => (
              <span
                key={`${item}-${idx}`}
                className="flex shrink-0 items-center gap-10 whitespace-nowrap font-serif text-base text-ink-secondary sm:text-lg"
              >
                <span>{item}</span>
                <span aria-hidden="true" className="text-brass">
                  +
                </span>
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? "Resume services marquee" : "Pause services marquee"}
          className="shrink-0 whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-medium text-muted-stone transition-colors hover:border-brass hover:text-ink"
        >
          {paused ? "Play" : "Pause"}
        </button>
      </div>
    </section>
  );
}

export function QuickTrackForm() {
  const router = useRouter();
  const [code, setCode] = useState("");

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      router.push("/track");
      return;
    }
    router.push(`/track?code=${encodeURIComponent(trimmed)}`);
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-2.5 sm:flex-row">
      <input
        type="text"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Enter code (SPBP-XXXX-XXXX-XXXX-XXXX)"
        aria-label="Tracking code"
        className="w-full flex-1 rounded-full border border-chiseled bg-paper px-5 py-3 text-sm text-ink placeholder:text-ash-stone"
      />
      <button
        type="submit"
        className="shrink-0 whitespace-nowrap rounded-full bg-umber px-6 py-3 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover sm:text-sm"
      >
        Check Status
      </button>
    </form>
  );
}
