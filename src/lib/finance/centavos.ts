export const MAX_CENTAVOS = 100_000_000_000; // PHP 1,000,000,000.00

/** Formats integer PHP centavos as "PHP 1,234.50". */
export function formatPhp(centavos: number): string {
  const sign = centavos < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(centavos));
  const pesos = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${sign}PHP ${pesos.toLocaleString("en-PH")}.${cents}`;
}

/** Converts a decimal peso amount (string or number) safely to integer centavos without float drift. */
export function parsePesosToCentavos(input: string | number): number {
  const raw =
    typeof input === "number"
      ? Number.isFinite(input)
        ? input.toFixed(2)
        : ""
      : input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid PHP amount: ${input}`);
  }
  const [whole, frac = ""] = raw.split(".");
  const centavos = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos > MAX_CENTAVOS) {
    throw new Error("Amount must be a positive PHP value within allowed limits");
  }
  return centavos;
}

/** Converts a non-negative decimal peso amount (0 allowed, empty string -> 0) safely to integer centavos. */
export function parseNonNegativePesosToCentavos(input: string | number): number {
  if (typeof input === "string" && input.trim() === "") {
    return 0;
  }
  const raw =
    typeof input === "number"
      ? Number.isFinite(input)
        ? input.toFixed(2)
        : ""
      : input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid PHP amount: ${input}`);
  }
  const [whole, frac = ""] = raw.split(".");
  const centavos = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos) || centavos < 0 || centavos > MAX_CENTAVOS) {
    throw new Error("Amount must be a non-negative PHP value within allowed limits");
  }
  return centavos;
}

export function assertPositiveCentavos(centavos: number): number {
  if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos > MAX_CENTAVOS) {
    throw new Error("Amount in centavos must be a positive safe integer");
  }
  return centavos;
}
