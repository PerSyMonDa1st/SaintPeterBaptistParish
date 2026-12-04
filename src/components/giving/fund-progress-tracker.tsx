"use client";

import { ArrowUpRight, Check } from "lucide-react";
import { AnimatedNumber } from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import { InlineRefreshBadge, SectionLoader } from "@/components/ui/spinner";
import { localizeFund } from "@/i18n/content-overlays";
import { useLocale } from "@/i18n/context";
import { interpolate } from "@/i18n/format";
import type { PublicFundsResponse } from "@/lib/finance/public-funds";
import { cn } from "@/lib/utils";

function formatPhpDisplay(centavos: number): string {
  return `₱${(centavos / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface FundProgressTrackerProps {
  data: PublicFundsResponse | null;
  loading?: boolean;
  refreshing?: boolean;
  selectedFundId?: string;
  onSelectFund?: (fundId: string) => void;
}

export function FundProgressTracker({
  data,
  loading = false,
  refreshing = false,
  selectedFundId,
  onSelectFund,
}: FundProgressTrackerProps) {
  const { locale, t } = useLocale();
  const tracker = t.give.tracker;

  return (
    <Card
      eyebrow={tracker.eyebrow}
      title={tracker.title}
      subtitle={tracker.subtitle}
      action={
        refreshing ? <InlineRefreshBadge label={tracker.refreshing} /> : undefined
      }
    >
      {loading && !data ? (
        <SectionLoader label={tracker.loading} rows={3} />
      ) : !data || data.funds.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-chiseled bg-limestone p-8 text-center text-sm text-muted-stone">
          {tracker.emptyFunds}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-parchment bg-limestone p-4 sm:p-5">
              <div className="text-xs font-medium text-muted-stone">
                {tracker.totalGatheredLabel}
              </div>
              <div className="mt-1.5 font-serif text-2xl font-medium text-ink sm:text-3xl">
                <AnimatedNumber
                  value={data.summary.totalConfirmedCentavos / 100}
                  format={(v) =>
                    `₱${v.toLocaleString("en-PH", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`
                  }
                />
              </div>
              {data.summary.totalPendingCount > 0 && (
                <p className="mt-1.5 text-[11px] font-medium text-brass-deep">
                  {interpolate(tracker.pendingVerificationNote, {
                    count: data.summary.totalPendingCount,
                    amount: formatPhpDisplay(data.summary.totalPendingCentavos),
                  })}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-parchment bg-limestone p-4 sm:p-5">
              <div className="text-xs font-medium text-muted-stone">
                {tracker.confirmedGiftsLabel}
              </div>
              <div className="tabular-nums mt-1.5 font-serif text-2xl font-medium text-ink sm:text-3xl">
                <AnimatedNumber
                  value={data.summary.totalConfirmedCount}
                  format={(v) => Math.round(v).toLocaleString("en-PH")}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-parchment bg-limestone p-4 sm:p-5">
              <div className="text-xs font-medium text-muted-stone">
                {tracker.activePledgesLabel}
              </div>
              <div className="tabular-nums mt-1.5 font-serif text-2xl font-medium text-ink sm:text-3xl">
                <AnimatedNumber
                  value={data.summary.totalActivePledgeCount}
                  format={(v) => Math.round(v).toLocaleString("en-PH")}
                />
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {data.funds.map((rawFund) => {
              const localized = localizeFund(rawFund, locale);
              const isSelected = selectedFundId === rawFund.id;
              const hasGoal = rawFund.goalCentavos !== null && rawFund.goalCentavos > 0;
              const progressPct = rawFund.goalProgressPercent ?? 0;
              const goalReached = hasGoal && progressPct >= 100;
              const barPercent = hasGoal
                ? Math.min(100, Math.max(rawFund.confirmedCentavos > 0 ? 3 : 0, progressPct))
                : 0;

              const confirmedLabel =
                rawFund.confirmedCount === 1
                  ? tracker.singleGiftCount
                  : interpolate(tracker.giftsCount, {
                      count: rawFund.confirmedCount,
                    });

              const pledgeLabel =
                rawFund.activePledgeCount === 1
                  ? tracker.singlePledgeBadge
                  : interpolate(tracker.pledgesBadge, {
                      count: rawFund.activePledgeCount,
                    });

              return (
                <div
                  key={rawFund.id}
                  className={cn(
                    "flex flex-col justify-between gap-4 rounded-2xl border p-5 transition-colors",
                    isSelected
                      ? "border-umber/45 bg-brass-wash/55"
                      : "border-chiseled bg-limestone/65 hover:border-brass/60"
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-serif text-lg font-medium leading-snug text-ink">
                            {localized.name}
                          </h3>
                          <span className="rounded-full border border-chiseled bg-paper px-2 py-0.5 font-mono text-[11px] font-semibold text-umber">
                            {rawFund.code}
                          </span>
                        </div>
                        {localized.description && (
                          <p className="mt-1 text-xs leading-relaxed text-muted-stone">
                            {localized.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {hasGoal && rawFund.goalCentavos !== null ? (
                      <>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <span className="tabular-nums font-serif text-xl font-medium text-ink">
                              {formatPhpDisplay(rawFund.confirmedCentavos)}
                            </span>
                            <span className="tabular-nums text-xs text-muted-stone">
                              {interpolate(tracker.ofGoal, {
                                goal: formatPhpDisplay(rawFund.goalCentavos),
                              })}
                            </span>
                          </div>
                          <span
                            className={cn(
                              "tabular-nums rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                              goalReached
                                ? "border-olive/25 bg-olive-wash text-olive"
                                : "border-chiseled bg-paper text-muted-stone"
                            )}
                          >
                            {goalReached
                              ? interpolate(tracker.goalReached, { percent: progressPct })
                              : interpolate(tracker.percentFunded, { percent: progressPct })}
                          </span>
                        </div>

                        <div
                          className="h-2.5 w-full overflow-hidden rounded-full bg-parchment"
                          role="progressbar"
                          aria-valuenow={Math.min(100, Math.round(progressPct))}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={localized.name}
                        >
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-500 ease-out",
                              goalReached
                                ? "bg-olive"
                                : isSelected
                                  ? "bg-umber"
                                  : "bg-brass"
                            )}
                            style={{ width: `${barPercent}%` }}
                          />
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-end justify-between gap-2 pt-1">
                        <div>
                          <div className="text-[11px] font-medium text-muted-stone">
                            {tracker.totalGatheredShort}
                          </div>
                          <div className="tabular-nums font-serif text-2xl font-medium text-ink">
                            {formatPhpDisplay(rawFund.confirmedCentavos)}
                          </div>
                        </div>
                        <span className="rounded-full border border-chiseled bg-paper px-2.5 py-1 text-[11px] font-medium text-muted-stone">
                          {tracker.ongoingFundBadge}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-parchment pt-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-stone">
                      <span>{confirmedLabel}</span>
                      {rawFund.pendingCentavos > 0 && (
                        <span className="rounded-full border border-brass/30 bg-brass-wash px-2 py-0.5 font-medium text-brass-deep">
                          {interpolate(tracker.pendingAmountBadge, {
                            amount: formatPhpDisplay(rawFund.pendingCentavos),
                          })}
                        </span>
                      )}
                      {rawFund.activePledgeCount > 0 && (
                        <span className="rounded-full border border-olive/25 bg-olive-wash px-2 py-0.5 font-medium text-olive">
                          {pledgeLabel}
                        </span>
                      )}
                    </div>

                    {onSelectFund && (
                      <button
                        type="button"
                        onClick={() => onSelectFund(rawFund.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
                          isSelected
                            ? "bg-umber text-walnut-ink"
                            : "border border-chiseled bg-paper text-umber hover:border-brass hover:bg-travertine"
                        )}
                      >
                        {isSelected ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tracker.selectedFundBadge}</span>
                          </>
                        ) : (
                          <>
                            <span>{tracker.giveToFundCta}</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
