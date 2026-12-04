import { describe, expect, it } from "vitest";
import { buildPublicFundsProgress } from "@/lib/finance/public-funds";

describe("buildPublicFundsProgress", () => {
  const sampleFunds = [
    {
      id: "f-bldg",
      code: "BLDG",
      name: "Building Fund",
      description: "Church repairs",
      goalCentavos: 1_000_000,
    },
    {
      id: "f-gen",
      code: "GEN",
      name: "General Parish Fund",
      description: null,
      goalCentavos: null,
    },
    {
      id: "f-car",
      code: "CARITAS",
      name: "Caritas Fund",
      description: "Outreach",
      goalCentavos: 500_000,
    },
  ];

  it("returns zeroed stats with 0% for goal funds and null for ongoing funds", () => {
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
      goalCentavos: 1_000_000,
      confirmedCentavos: 0,
      goalProgressPercent: 0,
    });
    expect(result.funds[1]).toMatchObject({
      code: "GEN",
      goalCentavos: null,
      confirmedCentavos: 0,
      goalProgressPercent: null,
    });
  });

  it("computes goal progress percent only for goal funds and keeps ongoing funds null", () => {
    const result = buildPublicFundsProgress(
      sampleFunds,
      [
        { fundId: "f-bldg", status: "CONFIRMED", totalCentavos: 255_000, count: 3 },
        { fundId: "f-bldg", status: "PENDING_VERIFICATION", totalCentavos: 150_000, count: 1 },
        { fundId: "f-gen", status: "CONFIRMED", totalCentavos: 100, count: 1 },
        { fundId: "f-car", status: "CONFIRMED", totalCentavos: 560_000, count: 4 },
        // Unrelated/inactive fund should be ignored in public totals
        { fundId: "f-hidden", status: "CONFIRMED", totalCentavos: 999_900, count: 5 },
      ],
      [
        { fundId: "f-bldg", count: 2, totalCentavos: 200_000 },
        { fundId: "f-car", count: 1, totalCentavos: 50_000 },
        { fundId: "f-hidden", count: 4, totalCentavos: 400_000 },
      ],
      "2026-12-04T03:10:00.000Z"
    );

    expect(result.summary).toEqual({
      totalConfirmedCentavos: 815_100,
      totalConfirmedCount: 8,
      totalPendingCentavos: 150_000,
      totalPendingCount: 1,
      totalActivePledgeCount: 3,
      updatedAt: "2026-12-04T03:10:00.000Z",
    });

    const bldg = result.funds.find((f) => f.code === "BLDG")!;
    expect(bldg.goalProgressPercent).toBe(25.5);
    expect(bldg.pendingCentavos).toBe(150_000);
    expect(bldg.activePledgeCount).toBe(2);

    // Ongoing fund (no goal) must stay null even when donations exist
    const gen = result.funds.find((f) => f.code === "GEN")!;
    expect(gen.confirmedCentavos).toBe(100);
    expect(gen.goalCentavos).toBeNull();
    expect(gen.goalProgressPercent).toBeNull();

    // Goal exceeded (> 100%)
    const car = result.funds.find((f) => f.code === "CARITAS")!;
    expect(car.goalProgressPercent).toBe(112);
    expect(car.activePledgeCount).toBe(1);
  });
});
