"use client";

import { ArrowRight, ArrowUpRight, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AnimatedBackground,
  AnimatedGroup,
  InView,
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogTrigger,
  TransitionPanel,
} from "@/components/motion-primitives";
import { cn } from "@/lib/utils";

export interface PublicMinistryItem {
  id: string;
  name: string;
  category: string;
  description: string | null;
  memberCount: number;
}

const CATEGORY_TABS = [
  { id: "ALL", label: "All Ministries" },
  { id: "LITURGICAL", label: "Liturgical" },
  { id: "SOCIAL_ACTION", label: "Social Action" },
  { id: "YOUTH", label: "Youth" },
  { id: "FORMATION", label: "Formation" },
  { id: "FINANCE_ADMIN", label: "Parish Finance" },
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  LITURGICAL: "Liturgical Ministry",
  SOCIAL_ACTION: "Social Action & Caritas",
  YOUTH: "Youth Ministry",
  FORMATION: "Faith Formation",
  FINANCE_ADMIN: "Finance & Administration",
};

export function MinistriesDirectory({
  ministries,
}: {
  ministries: PublicMinistryItem[];
}) {
  const [category, setCategory] = useState<string>("ALL");

  const availableTabs = useMemo(() => {
    const present = new Set(ministries.map((m) => m.category));
    return CATEGORY_TABS.filter((t) => t.id === "ALL" || present.has(t.id));
  }, [ministries]);

  const activeIndex = Math.max(
    0,
    availableTabs.findIndex((t) => t.id === category)
  );

  const tabLists = useMemo(
    () =>
      availableTabs.map((t) =>
        t.id === "ALL" ? ministries : ministries.filter((m) => m.category === t.id)
      ),
    [availableTabs, ministries]
  );

  return (
    <div className="space-y-10">
      <InView>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-chiseled pb-6">
          <div
            role="tablist"
            aria-label="Filter ministries by category"
            className="inline-flex flex-wrap items-center gap-1 rounded-full border border-chiseled bg-paper p-1"
          >
            <AnimatedBackground
              value={category}
              onValueChange={(next) => {
                if (next) setCategory(next);
              }}
              className="rounded-full bg-umber"
              transition={{ type: "spring", bounce: 0.14, duration: 0.34 }}
            >
              {availableTabs.map((tab) => {
                const selected = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-id={tab.id}
                    className={cn(
                      "whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-colors",
                      selected ? "text-walnut-ink" : "text-muted-stone hover:text-ink"
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </AnimatedBackground>
          </div>

          <span className="tabular-nums text-xs font-medium text-muted-stone">
            {tabLists[activeIndex]?.length ?? 0} active{" "}
            {(tabLists[activeIndex]?.length ?? 0) === 1 ? "ministry" : "ministries"}
          </span>
        </div>
      </InView>

      <TransitionPanel activeIndex={activeIndex}>
        {tabLists.map((list, idx) => (
          <div key={idx}>
            {list.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-chiseled bg-paper p-12 text-center text-sm text-muted-stone">
                No parish ministries listed under this category yet.
              </div>
            ) : (
              <AnimatedGroup
                preset="blur-slide"
                className="grid gap-6 md:grid-cols-2"
                itemClassName="flex"
              >
                {list.map((m) => (
                  <article
                    key={m.id}
                    className="flex w-full flex-col justify-between rounded-2xl border border-chiseled bg-paper p-7 shadow-xs transition-colors hover:border-brass sm:p-8"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-serif italic text-brass">
                          {CATEGORY_LABELS[m.category] ?? m.category}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-parchment bg-limestone px-3 py-0.5 text-[11px] font-medium text-muted-stone tabular-nums">
                          <Users className="h-3 w-3 text-olive" aria-hidden="true" />
                          {m.memberCount > 0
                            ? `${m.memberCount} registered`
                            : "Open for volunteers"}
                        </span>
                      </div>

                      <h2 className="mt-3 font-serif text-2xl font-normal leading-snug text-ink">
                        {m.name}
                      </h2>

                      <p className="mt-3 text-sm leading-relaxed text-muted-stone">
                        {m.description ||
                          "Active parish group serving the community of San Pedro Bautista Parish in Old Moriones, Ocampo."}
                      </p>
                    </div>

                    <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-parchment pt-4">
                      <MorphingDialog>
                        <MorphingDialogTrigger className="inline-flex items-center gap-1.5 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 transition-colors hover:text-ink">
                          <span>Volunteer or inquire</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </MorphingDialogTrigger>
                        <MorphingDialogContainer>
                          <MorphingDialogContent className="p-6 sm:p-8">
                            <div className="flex items-start justify-between gap-4">
                              <div>
                                <p className="font-serif text-sm italic text-brass">
                                  {CATEGORY_LABELS[m.category] ?? m.category}
                                </p>
                                <h3 className="mt-1 font-serif text-2xl font-normal text-ink">
                                  {m.name}
                                </h3>
                              </div>
                              <MorphingDialogClose />
                            </div>
                            <p className="mt-4 text-sm leading-relaxed text-muted-stone">
                              {m.description ||
                                "Active parish group serving the community of San Pedro Bautista Parish in Old Moriones, Ocampo."}
                            </p>
                            <div className="mt-6 space-y-3 rounded-2xl border border-chiseled bg-limestone p-5 text-xs leading-relaxed text-ink-secondary">
                              <p className="font-semibold text-ink">How to join or coordinate</p>
                              <p>
                                Leave your contact details at the Parish Office in Old Moriones before or after Sunday Mass, or reserve a parish room for ministry meetings.
                              </p>
                            </div>
                            <div className="mt-6 flex flex-wrap justify-end gap-3">
                              <Link
                                href="/facilities"
                                className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-limestone px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
                              >
                                <span>Reserve Meeting Hall</span>
                                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </Link>
                              <Link
                                href="/give"
                                className="inline-flex items-center gap-1.5 rounded-md bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                              >
                                <span>Support Ministry Fund</span>
                                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </Link>
                            </div>
                          </MorphingDialogContent>
                        </MorphingDialogContainer>
                      </MorphingDialog>

                      <Link
                        href="/facilities"
                        className="text-xs font-medium text-muted-stone transition-colors hover:text-umber"
                      >
                        Schedule hall space
                      </Link>
                    </div>
                  </article>
                ))}
              </AnimatedGroup>
            )}
          </div>
        ))}
      </TransitionPanel>
    </div>
  );
}
