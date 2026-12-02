import { customType, pgEnum } from "drizzle-orm/pg-core";

export const nodeOriginEnum = pgEnum("node_origin", ["local", "cloud"]);
export type NodeOrigin = "local" | "cloud";

export const staffRoleEnum = pgEnum("staff_role", [
  "SUPER_ADMIN",
  "PARISH_PRIEST",
  "SECRETARY_STAFF",
  "TREASURER_FINANCE",
  "MINISTRY_LEAD",
]);
export type StaffRole =
  | "SUPER_ADMIN"
  | "PARISH_PRIEST"
  | "SECRETARY_STAFF"
  | "TREASURER_FINANCE"
  | "MINISTRY_LEAD";

/** PostgreSQL TSTZRANGE stored as canonical range literal string (e.g., "[2026-12-19T02:00:00Z,2026-12-19T03:00:00Z)"). */
export const tstzrange = customType<{ data: string; driverData: string }>({
  dataType() {
    return "tstzrange";
  },
});

export function toTstzRange(start: Date | string, end: Date | string): string {
  const s = typeof start === "string" ? new Date(start) : start;
  const e = typeof end === "string" ? new Date(end) : end;
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) {
    throw new Error("Invalid time range: end must be strictly after start");
  }
  return `[${s.toISOString()},${e.toISOString()})`;
}
