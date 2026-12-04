import { MAX_CENTAVOS } from "./centavos";

export const PHP_DENOMINATIONS_CENTAVOS = {
  "1000": 100000,
  "500": 50000,
  "200": 20000,
  "100": 10000,
  "50": 5000,
  "20": 2000,
  "10": 1000,
  "5": 500,
  "1": 100,
  "0.25": 25,
  "0.10": 10,
  "0.05": 5,
  "0.01": 1,
} as const;

export type DenominationKey = keyof typeof PHP_DENOMINATIONS_CENTAVOS;

/** Recomputes total integer centavos from a Philippine cash denomination map. */
export function computeDenominationsCentavos(denominations: Record<string, number>): number {
  let total = 0;
  for (const [denom, count] of Object.entries(denominations)) {
    if (!(denom in PHP_DENOMINATIONS_CENTAVOS)) {
      throw new Error(`Unsupported PHP denomination: ${denom}`);
    }
    if (!Number.isSafeInteger(count) || count < 0 || count > 1_000_000) {
      throw new Error(`Invalid count for denomination ${denom}: ${count}`);
    }
    const unitCentavos = PHP_DENOMINATIONS_CENTAVOS[denom as DenominationKey];
    total += unitCentavos * count;
    if (!Number.isSafeInteger(total) || total > MAX_CENTAVOS) {
      throw new Error("Offertory total exceeds maximum safe amount");
    }
  }
  return total;
}
