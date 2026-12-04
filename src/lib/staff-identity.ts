import type { StaffRole } from "@/db/schema/common";
import type { ClergyRole, PriestAssignmentStatus } from "@/db/schema/priests";

export const STAFF_HONORIFIC_OPTIONS = [
  "",
  "Rev. Fr.",
  "Fr.",
  "Msgr.",
  "Rev. Msgr.",
  "Most Rev.",
  "Rev.",
  "Sr.",
  "Bro.",
  "Mr.",
  "Ms.",
  "Mrs.",
] as const;

export const CLERGY_HONORIFIC_OPTIONS = [
  "Rev. Fr.",
  "Fr.",
  "Msgr.",
  "Rev. Msgr.",
  "Most Rev.",
  "Rev.",
] as const;

export const CLERGY_DESIGNATION_PRESETS = [
  "Parish Priest",
  "Parochial Vicar",
  "Parish Administrator",
  "Resident Priest",
  "Head Secretary",
  "Parish Treasurer",
  "Ministry Coordinator",
] as const;

export type StaffRoleIconKey = "shield" | "church" | "clipboard" | "landmark" | "users";

export interface StaffRoleMeta {
  label: string;
  shortLabel: string;
  scopeSummary: string;
  badgeClass: string;
  avatarClass: string;
  cardAccentClass: string;
  cardSurfaceClass: string;
  iconKey: StaffRoleIconKey;
}

export const STAFF_ROLE_META: Record<StaffRole, StaffRoleMeta> = {
  PARISH_PRIEST: {
    label: "Parish Priest",
    shortLabel: "Clergy",
    scopeSummary: "Pastoral leadership, sacraments, registers, certificates, financial oversight & audit",
    badgeClass: "border-brass/45 bg-brass-wash text-umber",
    avatarClass: "bg-umber text-walnut-ink ring-2 ring-brass/60",
    cardAccentClass: "border-l-4 border-l-brass",
    cardSurfaceClass: "bg-brass-wash/35",
    iconKey: "church",
  },
  SUPER_ADMIN: {
    label: "Super Admin",
    shortLabel: "Admin",
    scopeSummary: "Full parish system administration, staff accounts, dual-node sync & audit logs",
    badgeClass: "border-ink/30 bg-ink text-walnut-ink",
    avatarClass: "bg-ink text-walnut-ink",
    cardAccentClass: "border-l-4 border-l-ink",
    cardSurfaceClass: "bg-paper",
    iconKey: "shield",
  },
  SECRETARY_STAFF: {
    label: "Parish Secretary",
    shortLabel: "Secretary",
    scopeSummary: "Sacramental intake, Mass schedules, certificates, parishioner registry & walk-in ORs",
    badgeClass: "border-umber/25 bg-travertine text-umber",
    avatarClass: "bg-travertine text-umber border border-chiseled",
    cardAccentClass: "border-l-4 border-l-umber",
    cardSurfaceClass: "bg-paper",
    iconKey: "clipboard",
  },
  TREASURER_FINANCE: {
    label: "Parish Treasurer",
    shortLabel: "Finance",
    scopeSummary: "Funds, offertory counts, bank verification, expenses, receipt voids & financial reports",
    badgeClass: "border-olive/30 bg-olive-wash text-olive",
    avatarClass: "bg-olive-wash text-olive border border-olive/30",
    cardAccentClass: "border-l-4 border-l-olive",
    cardSurfaceClass: "bg-paper",
    iconKey: "landmark",
  },
  MINISTRY_LEAD: {
    label: "Ministry Lead",
    shortLabel: "Ministry",
    scopeSummary: "Assigned ministry roster, livestreams, parish journal & own-ministry room requests",
    badgeClass: "border-brass/35 bg-paper text-brass-deep",
    avatarClass: "bg-brass-wash text-brass-deep border border-brass/35",
    cardAccentClass: "border-l-4 border-l-brass-deep",
    cardSurfaceClass: "bg-paper",
    iconKey: "users",
  },
};

export interface ClergyRoleMeta {
  label: string;
  badgeClass: string;
  rank: number;
  description: string;
}

export const CLERGY_ROLE_META: Record<ClergyRole, ClergyRoleMeta> = {
  PARISH_PRIEST: {
    label: "Parish Priest",
    badgeClass: "border-brass/45 bg-brass-wash text-umber",
    rank: 1,
    description: "Pastor appointed by the Archbishop of Caceres to shepherd the parish community.",
  },
  PARISH_ADMINISTRATOR: {
    label: "Parish Administrator",
    badgeClass: "border-umber/30 bg-travertine text-umber",
    rank: 2,
    description: "Priest entrusted with temporal and pastoral administration of the parish.",
  },
  PAROCHIAL_VICAR: {
    label: "Parochial Vicar",
    badgeClass: "border-olive/30 bg-olive-wash text-olive",
    rank: 3,
    description: "Priest assigned alongside the Parish Priest in sacramental and pastoral ministry.",
  },
  RESIDENT_PRIEST: {
    label: "Resident Priest",
    badgeClass: "border-chiseled bg-travertine text-ink-secondary",
    rank: 4,
    description: "Priest in residence assisting with liturgical celebrations and pastoral care.",
  },
  GUEST_PRIEST: {
    label: "Assisting / Guest Priest",
    badgeClass: "border-chiseled bg-paper text-muted-stone",
    rank: 5,
    description: "Visiting or supply priest assisting for Masses, retreats, or special celebrations.",
  },
};

const KNOWN_PREFIXES = [
  "Rev. Msgr.",
  "Most Rev.",
  "Rev. Fr.",
  "Msgr.",
  "Rev.",
  "Fr.",
  "Sr.",
  "Bro.",
  "Mrs.",
  "Mr.",
  "Ms.",
] as const;

function hasKnownPrefix(name: string): boolean {
  const lower = name.toLowerCase();
  return KNOWN_PREFIXES.some((prefix) => {
    const p = prefix.toLowerCase();
    return lower === p || lower.startsWith(`${p} `);
  });
}

function stripKnownPrefix(name: string): string {
  let cleaned = name.trim();
  for (const prefix of KNOWN_PREFIXES) {
    const lower = cleaned.toLowerCase();
    const p = prefix.toLowerCase();
    if (lower.startsWith(`${p} `)) {
      cleaned = cleaned.slice(prefix.length).trim();
      break;
    }
  }
  return cleaned;
}

export function formatStaffDisplayName(
  fullName: string,
  honorific?: string | null,
  role?: StaffRole
): string {
  const trimmedName = fullName.trim();
  if (!trimmedName) return "";
  if (hasKnownPrefix(trimmedName)) {
    return trimmedName;
  }
  const explicitHonorific = honorific?.trim();
  if (explicitHonorific) {
    return `${explicitHonorific} ${trimmedName}`;
  }
  if (role === "PARISH_PRIEST") {
    return `Rev. Fr. ${trimmedName}`;
  }
  return trimmedName;
}

export function getStaffInitials(fullName: string): string {
  const cleaned = stripKnownPrefix(fullName);
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function formatPriestTerm(
  termStart: string,
  termEnd: string | null,
  status: PriestAssignmentStatus,
  presentLabel = "Present"
): string {
  const start = termStart.trim();
  const end = termEnd?.trim();
  if (end) {
    return `${start} – ${end}`;
  }
  if (status === "CURRENT") {
    if (/current|present/i.test(start)) {
      return start;
    }
    return `${start} – ${presentLabel}`;
  }
  return start;
}

function extractTermYear(termStart: string): number | null {
  const match = termStart.match(/\b(1\d{3}|2\d{3})\b/);
  return match ? Number(match[1]) : null;
}

export function sortPriestsByPrecedence<
  T extends {
    clergyRole: ClergyRole;
    sortOrder: number;
    termStart: string;
    fullName: string;
  },
>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    const rankDiff =
      (CLERGY_ROLE_META[a.clergyRole]?.rank ?? 99) -
      (CLERGY_ROLE_META[b.clergyRole]?.rank ?? 99);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    const yearA = extractTermYear(a.termStart);
    const yearB = extractTermYear(b.termStart);
    if (yearA !== null && yearB !== null && yearA !== yearB) {
      return yearB - yearA;
    }
    if (yearA !== null && yearB === null) {
      return -1;
    }
    if (yearA === null && yearB !== null) {
      return 1;
    }
    const termDiff = b.termStart.localeCompare(a.termStart);
    if (termDiff !== 0) {
      return termDiff;
    }
    return a.fullName.localeCompare(b.fullName);
  });
}
