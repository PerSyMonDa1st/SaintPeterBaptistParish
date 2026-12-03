import { NextRequest } from "next/server";
import type { StaffRole } from "@/db/schema/common";
import { HttpError } from "@/lib/http";
import { assertSameOrigin, getCurrentStaffUser, type StaffSessionUser } from "./session";

export type Capability =
  | "staff:read"
  | "staff:manage"
  | "sync:read"
  | "sync:trigger"
  | "sync:resolve"
  | "giving:read"
  | "giving:walkin"
  | "giving:verify_bank"
  | "funds:read"
  | "funds:manage"
  | "offertory:read"
  | "offertory:create"
  | "receipts:read"
  | "receipts:void"
  | "finance:expenses"
  | "finance:reports"
  | "sacraments:manage"
  | "sacraments:confidential_docs"
  | "sacraments:register_cert"
  | "sacraments:revoke_cert"
  | "masses:read"
  | "masses:manage"
  | "livestream:manage"
  | "facilities:read"
  | "facilities:manage"
  | "facilities:request_own"
  | "registry:read"
  | "registry:manage"
  | "registry:own_ministry"
  | "priests:manage"
  | "blogs:manage"
  | "audit:all"
  | "audit:finance";

const ROLE_CAPABILITIES: Record<StaffRole, ReadonlySet<Capability>> = {
  SUPER_ADMIN: new Set<Capability>([
    "staff:read",
    "staff:manage",
    "priests:manage",
    "sync:read",
    "sync:trigger",
    "sync:resolve",
    "giving:read",
    "giving:walkin",
    "giving:verify_bank",
    "funds:read",
    "funds:manage",
    "offertory:read",
    "offertory:create",
    "receipts:read",
    "receipts:void",
    "finance:expenses",
    "finance:reports",
    "sacraments:manage",
    "sacraments:confidential_docs",
    "sacraments:register_cert",
    "sacraments:revoke_cert",
    "masses:read",
    "masses:manage",
    "livestream:manage",
    "facilities:read",
    "facilities:manage",
    "facilities:request_own",
    "registry:read",
    "registry:manage",
    "registry:own_ministry",
    "blogs:manage",
    "audit:all",
    "audit:finance",
  ]),
  PARISH_PRIEST: new Set<Capability>([
    "staff:read",
    "priests:manage",
    "sync:read",
    "giving:read",
    "funds:read",
    "offertory:read",
    "receipts:read",
    "receipts:void",
    "finance:reports",
    "sacraments:manage",
    "sacraments:confidential_docs",
    "sacraments:register_cert",
    "sacraments:revoke_cert",
    "masses:read",
    "masses:manage",
    "livestream:manage",
    "facilities:read",
    "facilities:manage",
    "registry:read",
    "registry:manage",
    "blogs:manage",
    "audit:all",
    "audit:finance",
  ]),
  SECRETARY_STAFF: new Set<Capability>([
    "priests:manage",
    "sync:read",
    "sync:trigger",
    "giving:read",
    "giving:walkin",
    "giving:verify_bank",
    "funds:read",
    "offertory:read",
    "offertory:create",
    "receipts:read",
    "sacraments:manage",
    "sacraments:confidential_docs",
    "sacraments:register_cert",
    "masses:read",
    "masses:manage",
    "livestream:manage",
    "facilities:read",
    "facilities:manage",
    "registry:read",
    "registry:manage",
    "blogs:manage",
  ]),
  TREASURER_FINANCE: new Set<Capability>([
    "sync:read",
    "sync:trigger",
    "giving:read",
    "giving:walkin",
    "giving:verify_bank",
    "funds:read",
    "funds:manage",
    "offertory:read",
    "offertory:create",
    "receipts:read",
    "receipts:void",
    "finance:expenses",
    "finance:reports",
    "facilities:read",
    "registry:read",
    "audit:finance",
  ]),
  MINISTRY_LEAD: new Set<Capability>([
    "masses:read",
    "livestream:manage",
    "facilities:read",
    "facilities:request_own",
    "registry:own_ministry",
    "blogs:manage",
  ]),
};

export function hasCapability(role: StaffRole, capability: Capability): boolean {
  return ROLE_CAPABILITIES[role].has(capability);
}

export function getRoleCapabilities(role: StaffRole): Capability[] {
  return Array.from(ROLE_CAPABILITIES[role]);
}

export async function requireStaffCapability(
  req: NextRequest,
  capability: Capability
): Promise<StaffSessionUser> {
  assertSameOrigin(req);
  const user = await getCurrentStaffUser();
  if (!user) {
    throw new HttpError(401, "Authentication required");
  }
  if (!hasCapability(user.role, capability)) {
    throw new HttpError(403, `Role ${user.role} lacks required capability: ${capability}`);
  }
  return user;
}

export async function requireStaffUser(req: NextRequest): Promise<StaffSessionUser> {
  assertSameOrigin(req);
  const user = await getCurrentStaffUser();
  if (!user) {
    throw new HttpError(401, "Authentication required");
  }
  return user;
}
