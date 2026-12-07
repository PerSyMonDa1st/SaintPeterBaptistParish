"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FundProgressTracker } from "@/components/giving/fund-progress-tracker";
import { GiveForms } from "@/components/giving/give-forms";
import { InView } from "@/components/motion-primitives";
import type { PublicFundsResponse } from "@/lib/finance/public-funds";

export function GiveWorkspace({
  initialData,
  sidebar,
}: {
  initialData: PublicFundsResponse | null;
  sidebar: React.ReactNode;
}) {
  const [data, setData] = useState<PublicFundsResponse | null>(initialData);
  const [loading, setLoading] = useState(initialData === null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedFundId, setSelectedFundId] = useState<string>(
    () => initialData?.funds[0]?.id ?? ""
  );

  const refreshTracker = useCallback(async (isInitial = false) => {
    if (!isInitial) {
      setRefreshing(true);
    }
    try {
      const res = await fetch("/api/public/funds", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as PublicFundsResponse;
      if (json && Array.isArray(json.funds)) {
        setData(json);
        if (json.funds[0]) {
          setSelectedFundId((prev) => prev || json.funds[0].id);
        }
      }
    } catch {
      // Non-fatal: retain previously displayed figures
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (initialData === null) {
      void refreshTracker(true);
    }

    const onFocus = () => {
      void refreshTracker(false);
    };
    window.addEventListener("focus", onFocus);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshTracker(false);
      }
    }, 30_000);

    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [initialData, refreshTracker]);

  function handleSelectFromTracker(fundId: string) {
    setSelectedFundId(fundId);
    const formEl = document.getElementById("give-form-section");
    if (formEl) {
      formEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
      <div
        id="give-form-section"
        className="scroll-mt-28 space-y-10 lg:col-span-8"
      >
        <InView>
          <GiveForms
            initialFunds={data?.funds}
            selectedFundId={selectedFundId}
            onFundSelect={setSelectedFundId}
            onSubmitted={() => void refreshTracker(false)}
          />
        </InView>

        <InView>
          <FundProgressTracker
            data={data}
            loading={loading}
            refreshing={refreshing}
            selectedFundId={selectedFundId}
            onSelectFund={handleSelectFromTracker}
          />
        </InView>
      </div>

      <InView className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">{sidebar}</InView>
    </div>
  );
}
