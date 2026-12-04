import { NextRequest } from "next/server";
import { HttpError } from "@/lib/http";
import { type Capability, getRoleCapabilities, hasCapability } from "./capabilities";
import { assertSameOrigin, getCurrentStaffUser, type StaffSessionUser } from "./session";

export { type Capability, getRoleCapabilities, hasCapability };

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
