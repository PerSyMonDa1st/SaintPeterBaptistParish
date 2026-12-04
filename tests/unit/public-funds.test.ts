import { describe, expect, it } from "vitest";
import { buildPublicFundsProgress } from "@/lib/finance/public-funds";

describe("buildPublicFundsProgress", () => {
  const sampleFunds = [
    { id: "f-bldg", code: "BLDG", name: "Building Fund", description: "Church repairs" },
    { id: "f-gen", code: "GEN", name: "General Parish Fund", description: null },
    { id: "f-car", code: "CARITAS", name: "Caritas Fund", description: "Outreach" },
  ];

  it("returns zeroed stats when there are no donations or pledges", () => {
    const result = buildPublicFundsProgress(sampleFunds, [], [], "2026-12-04T03:00:00.000Z");

    expect(result.summary).toEqual({
      totalConfirmedCentavos: 0,
      totalConfirmedCount: 0,
      totalPendingCentavos: 0,
      totalPendingCount: 0,
      totalActivePledgeCount: 0,
      updatedAt: "2026-12-04T03:00:00.000Z",
    });
    expect(result.funds).toHaveLength(3);
    expect(result.funds[0]).toMatchObject({
      code: "BLDG",
      confirmedCentavos: 0,
      confirmedCount: 0,
      pendingCentavos: 0,
      pendingCount: 0,
      activePledgeCount: 0,
      sharePercent: 0,
    });
  });

  it("aggregates confirmed, pending, and active pledges per public fund and computes shares", () => {
    const result = buildPublicFundsProgress(
      sampleFunds,
      [
        { fundId: "f-bldg", status: "CONFIRMED", totalCentavos: 750000, count: 3 },
        { fundId: "f-bldg", status: "PENDING_VERIFICATION", totalCentavos: 150000, count: 1 },
        { fundId: "f-gen", status: "CONFIRMED", totalCentavos: 250000, count: 2 },
        // Unrelated/inactive fund should be ignored in public totals
        { fundId: "f-hidden", status: "CONFIRMED", totalCentavos: 999900, count: 5 },
      ],
      [
        { fundId: "f-bldg", count: 2, totalCentavos: 200000 },
        { fundId: "f-car", count: 1, totalCentavos: 50000 },
        { fundId: "f-hidden", count: 4, totalCentavos: 400000 },
      ],
      "2026-12-04T03:10:00.000Z"
    );

    expect(result.summary).toEqual({
      totalConfirmedCentavos: 1000000,
      totalConfirmedCount: 5,
      totalPendingCentavos: 150000,
      totalPendingCount: 1,
      totalActivePledgeCount: 3,
      updatedAt: "2026-12-04T03:10:00.000Z",
    });

    const bldg = result.funds.find((f) => f.code === "BLDG")!;
    expect(bldg.confirmedCentavos).toBe(750000);
    expect(bldg.confirmedCount).toBe(3);
    expect(bldg.pendingCentavos).toBe(150000);
    expect(bldg.pendingCount).toBe(1);
    expect(bldg.activePledgeCount).toBe(2);
    expect(bldg.activePledgeCentavos).toBe(200000);
    expect(bldg.sharePercent).toBe(75);

    const gen = result.funds.find((f) => f.code === "GEN")!;
    expect(gen.sharePercent).toBe(25);

    const car = result.funds.find((f) => f.code === "CARITAS")!;
    expect(car.confirmedCentavos).toBe(0);
    expect(car.activePledgeCount).toBe(1);
    expect(car.sharePercent).toBe(0);
  });
});
