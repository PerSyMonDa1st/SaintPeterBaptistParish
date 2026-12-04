import { NextRequest } from "next/server";
import { asc, eq, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { ministries } from "@/db/schema/base-lookup";
import { ministryMemberships, parishioners } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { safeRevalidatePaths } from "@/lib/revalidate";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate } from "@/lib/time-slots";
import "@/lib/facilities/sync-applier";

const ministrySchema = z.object({
  kind: z.literal("MINISTRY"),
  name: z.string().trim().min(2).max(120),
  category: z.enum(["LITURGICAL", "SOCIAL_ACTION", "YOUTH", "FORMATION", "FINANCE_ADMIN"]),
  description: z.string().trim().max(500).nullable().optional(),
});

const membershipSchema = z.object({
  kind: z.literal("MEMBERSHIP"),
  ministryId: z.string().uuid(),
  parishionerId: z.string().uuid(),
  roleTitle: z.string().trim().max(80).nullable().optional(),
  joinedDate: z
    .union([
      z.string().refine(isValidCalendarDate, "Invalid calendar date (YYYY-MM-DD)"),
      z.literal(""),
      z.null(),
    ])
    .optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const db = getDb();
    const canManage = hasCapability(user.role, "registry:manage");
    const canManageOwn = hasCapability(user.role, "registry:own_ministry");

    const membershipSelect = () =>
      db
        .select({
          ...getTableColumns(ministryMemberships),
          ministryName: ministries.name,
          parishionerFirstName: parishioners.firstName,
          parishionerLastName: parishioners.lastName,
        })
        .from(ministryMemberships)
        .leftJoin(ministries, eq(ministryMemberships.ministryId, ministries.id))
        .leftJoin(parishioners, eq(ministryMemberships.parishionerId, parishioners.id));

    if (hasCapability(user.role, "registry:read")) {
      const [mins, mems] = await Promise.all([
        db.select().from(ministries).orderBy(asc(ministries.name)),
        membershipSelect().limit(300),
      ]);
      return jsonOk({
        ministries: mins,
        memberships: mems,
        canManage,
        canManageOwn,
        userMinistryId: user.ministryId,
      });
    }

    if (canManageOwn && user.ministryId) {
      const [mins, mems] = await Promise.all([
        db.select().from(ministries).where(eq(ministries.id, user.ministryId)),
        membershipSelect().where(eq(ministryMemberships.ministryId, user.ministryId)),
      ]);
      return jsonOk({
        ministries: mins,
        memberships: mems,
        canManage,
        canManageOwn,
        userMinistryId: user.ministryId,
      });
    }

    throw new HttpError(403, "Role not permitted to view ministries");
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffUser(req);
    const raw = await req.json();
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    if (raw?.kind === "MEMBERSHIP") {
      const body = membershipSchema.parse(raw);
      const canManageAll = hasCapability(user.role, "registry:manage");
      const canOwn =
        hasCapability(user.role, "registry:own_ministry") && user.ministryId === body.ministryId;
      if (!canManageAll && !canOwn) {
        throw new HttpError(403, "Not permitted to assign members to this ministry");
      }

      const [minRow, parRow] = await Promise.all([
        db
          .select({ id: ministries.id, isActive: ministries.isActive })
          .from(ministries)
          .where(eq(ministries.id, body.ministryId))
          .limit(1),
        db
          .select({ id: parishioners.id, isActive: parishioners.isActive })
          .from(parishioners)
          .where(eq(parishioners.id, body.parishionerId))
          .limit(1),
      ]);
      if (!minRow[0]) throw new HttpError(404, "Selected ministry not found");
      if (!minRow[0].isActive) throw new HttpError(409, "Selected ministry is inactive");
      if (!parRow[0]) throw new HttpError(404, "Selected parishioner not found");
      if (!parRow[0].isActive) throw new HttpError(409, "Selected parishioner profile is inactive");

      const id = uuidv7();
      const row = {
        id,
        ministryId: body.ministryId,
        parishionerId: body.parishionerId,
        roleTitle: body.roleTitle?.trim() ? body.roleTitle.trim() : null,
        joinedDate: body.joinedDate?.trim() ? body.joinedDate.trim() : null,
        status: "ACTIVE",
        originNode,
        updatedAt: now,
      };

      await db.transaction(async (tx) => {
        await tx.insert(ministryMemberships).values(row);
        await emitOutboxEvent(tx, {
          entityType: "ministry_memberships",
          entityId: id,
          operation: "UPSERT",
          originNode,
          payload: { ...row, updatedAt: now.toISOString() },
        });
        await writeAuditLog(tx, {
          actorId: user.id,
          actorRole: user.role,
          action: "MINISTRY_MEMBER_ASSIGNED",
          entityType: "ministry_memberships",
          entityId: id,
          afterState: row,
          originNode,
        });
      });
      safeRevalidatePaths(["/", "/ministries"]);
      return jsonOk({ membership: row }, 201);
    }

    if (!hasCapability(user.role, "registry:manage")) {
      throw new HttpError(403, "Only parish admin/secretary may create ministries");
    }

    const body = ministrySchema.parse(raw);
    const id = uuidv7();
    const row = {
      id,
      name: body.name,
      category: body.category,
      description: body.description?.trim() ? body.description.trim() : null,
      isActive: true,
      originNode,
      updatedAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(ministries).values(row);
      await emitOutboxEvent(tx, {
        entityType: "ministries",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...row, updatedAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "MINISTRY_CREATED",
        entityType: "ministries",
        entityId: id,
        afterState: row,
        originNode,
      });
    });

    safeRevalidatePaths(["/", "/ministries"]);
    return jsonOk({ ministry: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
