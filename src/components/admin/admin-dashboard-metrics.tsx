"use client";

import { ArrowUpRight, Building2, Landmark, RefreshCw, ScrollText } from "lucide-react";
import Link from "next/link";
import { AnimatedGroup, AnimatedNumber } from "@/components/motion-primitives";
import { cn } from "@/lib/utils";

export interface AdminMetricItem {
  label: string;
  value: number;
  href: string;
  kind: "bank" | "sacrament" | "facility" | "sync";
  tone: string;
}

const ICONS = {
  bank: Landmark,
  sacrament: ScrollText,
  facility: Building2,
  sync: RefreshCw,
} as const;

export function AdminDashboardMetrics({ metrics }: { metrics: AdminMetricItem[] }) {
  return (
    <AnimatedGroup
      preset="blur-slide"
      className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
      itemClassName="flex"
    >
      {metrics.map((m) => {
        const Icon = ICONS[m.kind];
        return (
          <Link
            key={m.label}
            href={m.href}
            className={cn(
              "group flex w-full flex-col justify-between rounded-3xl border p-6 transition-colors hover:border-brass",
              m.tone
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold opacity-85">{m.label}</span>
              <Icon className="h-4 w-4 opacity-70 transition-opacity group-hover:opacity-100" aria-hidden="true" />
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-2">
              <div className="font-serif text-4xl font-normal">
                <AnimatedNumber value={m.value} />
              </div>
              <ArrowUpRight className="h-4 w-4 opacity-50 transition-opacity group-hover:opacity-100" aria-hidden="true" />
            </div>
          </Link>
        );
      })}
    </AnimatedGroup>
  );
}
