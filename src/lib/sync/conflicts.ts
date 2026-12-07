import type { NodeOrigin } from "@/db/schema/common";

const STATUS_PRECEDENCE: Record<string, number> = {
  VOIDED: 100,
  REVOKED: 100,
  REFUNDED: 95,
  CANCELLED: 90,
  DECLINED: 90,
  REJECTED: 90,
  COMPLETED: 85,
  OFFERED: 85,
  DEPOSITED: 80,
  CONFIRMED: 75,
  APPROVED: 70,
  FAILED: 60,
  EXPIRED: 55,
  MISSING_REQUIREMENTS: 50,
  PENDING_REVIEW: 45,
  PENDING_VERIFICATION: 40,
  RECORDED: 30,
  PENDING_PAYMENT: 30,
  PENDING_APPROVAL: 20,
  AWAITING_PAYMENT: 15,
};

export function resolveStatusPrecedence(
  localStatus: string,
  remoteStatus: string,
  tieBreaker?: {
    localUpdatedAt?: Date | null;
    remoteUpdatedAt?: Date | null;
  }
): string {
  if (localStatus === remoteStatus) return localStatus;
  const localRank = STATUS_PRECEDENCE[localStatus] ?? 0;
  const remoteRank = STATUS_PRECEDENCE[remoteStatus] ?? 0;
  if (remoteRank !== localRank) {
    return remoteRank > localRank ? remoteStatus : localStatus;
  }

  const localMs = tieBreaker?.localUpdatedAt?.getTime();
  const remoteMs = tieBreaker?.remoteUpdatedAt?.getTime();
  if (
    typeof localMs === "number" &&
    typeof remoteMs === "number" &&
    Number.isFinite(localMs) &&
    Number.isFinite(remoteMs) &&
    remoteMs !== localMs
  ) {
    return remoteMs > localMs ? remoteStatus : localStatus;
  }

  // Deterministic commutative tie-breaker so both nodes converge identically.
  return remoteStatus.localeCompare(localStatus) < 0 ? remoteStatus : localStatus;
}

export function resolveMutableLww(
  local: { version: number; updatedAt: Date; originNode: NodeOrigin },
  remote: { version: number; updatedAt: Date; originNode: NodeOrigin }
): "local" | "remote" {
  if (remote.version !== local.version) {
    return remote.version > local.version ? "remote" : "local";
  }
  const localMs = local.updatedAt.getTime();
  const remoteMs = remote.updatedAt.getTime();
  if (remoteMs !== localMs) {
    return remoteMs > localMs ? "remote" : "local";
  }
  return local.originNode === "local" ? "local" : "remote";
}
