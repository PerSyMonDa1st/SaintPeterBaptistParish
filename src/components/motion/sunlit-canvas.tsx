"use client";

import { useEffect, useRef } from "react";

interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
}

/**
 * Self-pausing sunlit sanctuary light canvas inspired by Scrolltide's Arbor / House
 * daylight atmosphere. Renders drifting golden-hour light washes, diagonal cathedral
 * sun shafts, and subtle floating motes. Auto-pauses off-screen and honors
 * prefers-reduced-motion with a single static frame.
 */
export function SunlitSanctuaryCanvas({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let isVisible = true;
    let startTime = performance.now();

    const motes: Mote[] = [];

    const initMotes = () => {
      motes.length = 0;
      const count = Math.min(38, Math.max(16, Math.floor((width * height) / 36000)));
      for (let i = 0; i < count; i++) {
        motes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: 0.9 + Math.random() * 2.1,
          vx: (Math.random() - 0.35) * 0.16,
          vy: -(0.08 + Math.random() * 0.22),
          alpha: 0.14 + Math.random() * 0.28,
          phase: Math.random() * Math.PI * 2,
        });
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initMotes();
    };

    const drawFrame = (now: number) => {
      const t = (now - startTime) * 0.00028;

      ctx.clearRect(0, 0, width, height);

      // Base warm limestone sunlit wash
      const baseGrad = ctx.createLinearGradient(0, 0, width, height);
      baseGrad.addColorStop(0, "#FAF6EE");
      baseGrad.addColorStop(0.52, "#F3ECE0");
      baseGrad.addColorStop(1, "#EAE1D1");
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, width, height);

      // Drifting sunlit mesh orbs (Arbor / Solar Bloom warmth)
      const orbs = [
        {
          cx: width * (0.76 + Math.sin(t * 0.9) * 0.06),
          cy: height * (0.22 + Math.cos(t * 0.7) * 0.05),
          r: Math.max(width, height) * 0.56,
          inner: "rgba(218, 173, 98, 0.34)",
          mid: "rgba(229, 198, 146, 0.14)",
          outer: "rgba(246, 243, 236, 0)",
        },
        {
          cx: width * (0.24 + Math.cos(t * 0.65) * 0.05),
          cy: height * (0.78 + Math.sin(t * 0.8) * 0.05),
          r: Math.max(width, height) * 0.48,
          inner: "rgba(181, 146, 108, 0.18)",
          mid: "rgba(215, 204, 184, 0.09)",
          outer: "rgba(246, 243, 236, 0)",
        },
        {
          cx: width * (0.52 + Math.sin(t * 0.5 + 1.4) * 0.07),
          cy: height * (0.46 + Math.cos(t * 0.55) * 0.05),
          r: Math.max(width, height) * 0.42,
          inner: "rgba(255, 251, 242, 0.65)",
          mid: "rgba(250, 244, 233, 0.25)",
          outer: "rgba(250, 244, 233, 0)",
        },
      ];

      for (const orb of orbs) {
        const g = ctx.createRadialGradient(orb.cx, orb.cy, 0, orb.cx, orb.cy, orb.r);
        g.addColorStop(0, orb.inner);
        g.addColorStop(0.55, orb.mid);
        g.addColorStop(1, orb.outer);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }

      // Soft diagonal morning cathedral light shafts
      ctx.save();
      const shaftBaseX = width * 0.72;
      for (let i = 0; i < 3; i++) {
        const sway = Math.sin(t * (0.7 + i * 0.2) + i * 1.3) * 28;
        const xTop = shaftBaseX + (i - 1) * (width * 0.14) + sway;
        const spread = width * (0.14 + i * 0.03);
        const shaftGrad = ctx.createLinearGradient(xTop, 0, xTop - width * 0.28, height);
        shaftGrad.addColorStop(0, "rgba(255, 249, 236, 0.42)");
        shaftGrad.addColorStop(0.45, "rgba(232, 196, 134, 0.14)");
        shaftGrad.addColorStop(1, "rgba(246, 243, 236, 0)");

        ctx.fillStyle = shaftGrad;
        ctx.beginPath();
        ctx.moveTo(xTop - spread * 0.45, 0);
        ctx.lineTo(xTop + spread * 0.45, 0);
        ctx.lineTo(xTop - width * 0.24 + spread * 0.9, height);
        ctx.lineTo(xTop - width * 0.36 - spread * 0.6, height);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Gentle sunlit dust motes
      for (const m of motes) {
        if (!prefersReduced) {
          m.x += m.vx + Math.sin(t * 2.2 + m.phase) * 0.08;
          m.y += m.vy;
          if (m.y < -8) {
            m.y = height + 8;
            m.x = Math.random() * width;
          }
          if (m.x < -8) m.x = width + 8;
          if (m.x > width + 8) m.x = -8;
        }
        const twinkle = 0.65 + 0.35 * Math.sin(t * 3.5 + m.phase);
        ctx.fillStyle = `rgba(158, 110, 43, ${(m.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    resize();
    drawFrame(performance.now());

    if (prefersReduced) {
      window.addEventListener("resize", resize);
      return () => window.removeEventListener("resize", resize);
    }

    const loop = (now: number) => {
      if (isVisible && !document.hidden) {
        drawFrame(now);
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (!rafId && isVisible && !document.hidden) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) startLoop();
      },
      { threshold: 0.01 }
    );
    observer.observe(canvas);

    const onVisibility = () => {
      if (!document.hidden) {
        startTime = performance.now() - (performance.now() - startTime);
        startLoop();
      }
    };

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    startLoop();

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}
