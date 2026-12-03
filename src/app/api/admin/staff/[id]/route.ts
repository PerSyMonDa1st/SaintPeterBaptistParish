import { NextRequest } from "next/server";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { staffSessions, staffUsers } from "@/db/schema/auth";
import { ministries } from "@/db/schema/base-lookup";
import { writeAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth/password";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const idParamSchema = z.string().uuid("Invalid staff user ID");

const patchStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(160).optional(),
  honorific: z.string().trim().max(32).nullable().optional(),
  titleLabel: z.string().trim().max(80).nullable().optional(),
  email: z.string().trim().email().optional(),
  password: z.string().min(8).optional(),
  role: z
    .enum(["SUPER_ADMIN", "PARISH_PRIEST", "SECRETARY_STAFF", "TREASURER_FINANCE", "MINISTRY_LEAD"])
    .optional(),
  ministryId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

function parseId(rawId: string): string {
  const parsed = idParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid staff user ID");
  }
  return parsed.data;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "staff:read");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);

    const rows = await getDb()
      .select({
        id: staffUsers.id,
        email: staffUsers.email,
        fullName: staffUsers.fullName,
        honorific: staffUsers.honorific,
        titleLabel: staffUsers.titleLabel,
        role: staffUsers.role,
        ministryId: staffUsers.ministryId,
        ministryName: ministries.name,
        isActive: staffUsers.isActive,
        createdAt: staffUsers.createdAt,
      })
      .from(staffUsers)
      .leftJoin(ministries, eq(staffUsers.ministryId, ministries.id))
      .where(eq(staffUsers.id, id))
      .limit(1);

    if (!rows[0]) throw new HttpError(404, "Staff user not found");
    return jsonOk({ staff: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireStaffCapability(req, "staff:manage");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);
    const body = patchStaffSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const nextPasswordHash = body.password ? await hashPassword(body.password) : undefined;

    const updated = await getDb().transaction(async (tx) => {
      const existing = await tx.select().from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Staff user not found");

      const current = existing[0];
      const nextRole = body.role ?? current.role;
      const nextIsActive = body.isActive ?? current.isActive;
      const nextMinistryId =
        body.ministryId !== undefined ? body.ministryId : current.ministryId;
      const nextEmail = body.email ? body.email.trim().toLowerCase() : current.email;
      const nextFullName = body.fullName ?? current.fullName;
      const nextHonorific =
        body.honorific !== undefined
          ? body.honorific?.trim()
            ? body.honorific.trim()
            : null
          : current.honorific;
      const nextTitleLabel =
        body.titleLabel !== undefined
          ? body.titleLabel?.trim()
            ? body.titleLabel.trim()
            : null
          : current.titleLabel;

      if (id === actor.id) {
        if (!nextIsActive) {
          throw new HttpError(400, "You cannot deactivate your own account");
        }
        if (current.role === "SUPER_ADMIN" && nextRole !== "SUPER_ADMIN") {
          throw new HttpError(400, "You cannot remove your own SUPER_ADMIN role");
        }
      }

      if (
        current.role === "SUPER_ADMIN" &&
        current.isActive &&
        (nextRole !== "SUPER_ADMIN" || !nextIsActive)
      ) {
        const [{ count }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(staffUsers)
          .where(
            and(
              eq(staffUsers.role, "SUPER_ADMIN"),
              eq(staffUsers.isActive, true),
              ne(staffUsers.id, id)
            )
          );
        if (count === 0) {
          throw new HttpError(409, "Cannot deactivate or demote the last active SUPER_ADMIN account");
        }
      }

      if (nextRole === "MINISTRY_LEAD" && !nextMinistryId) {
        throw new HttpError(400, "Ministry assignment is required for MINISTRY_LEAD role");
      }

      if (nextMinistryId) {
        const minRows = await tx
          .select({ id: ministries.id })
          .from(ministries)
          .where(eq(ministries.id, nextMinistryId))
          .limit(1);
        if (!minRows[0]) {
          throw new HttpError(400, "Selected ministry does not exist");
        }
      }

      const rows = await tx
        .update(staffUsers)
        .set({
          fullName: nextFullName,
          honorific: nextHonorific,
          titleLabel: nextTitleLabel,
          email: nextEmail,
          ...(nextPasswordHash ? { passwordHash: nextPasswordHash } : {}),
          role: nextRole,
          ministryId: nextMinistryId,
          isActive: nextIsActive,
          updatedAt: now,
        })
        .where(eq(staffUsers.id, id))
        .returning();

      if (!nextIsActive) {
        await tx.delete(staffSessions).where(eq(staffSessions.staffUserId, id));
      }

      await emitOutboxEvent(tx, {
        entityType: "staff_users",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...rows[0],
          updatedAt: now.toISOString(),
          createdAt: rows[0].createdAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "STAFF_USER_UPDATED",
        entityType: "staff_users",
        entityId: id,
        beforeState: {
          fullName: current.fullName,
          honorific: current.honorific,
          titleLabel: current.titleLabel,
          email: current.email,
          role: current.role,
          ministryId: current.ministryId,
          isActive: current.isActive,
        },
        afterState: {
          fullName: rows[0].fullName,
          honorific: rows[0].honorific,
          titleLabel: rows[0].titleLabel,
          email: rows[0].email,
          role: rows[0].role,
          ministryId: rows[0].ministryId,
          isActive: rows[0].isActive,
          passwordReset: Boolean(nextPasswordHash),
        },
        originNode,
      });

      return rows[0];
    });

    return jsonOk({
      staff: {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        honorific: updated.honorific,
        titleLabel: updated.titleLabel,
        role: updated.role,
        ministryId: updated.ministryId,
        isActive: updated.isActive,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireStaffCapability(req, "staff:manage");
    const { id: rawId } = await context.params;
    const id = parseId(rawId);

    if (id === actor.id) {
      throw new HttpError(400, "You cannot delete your own account");
    }

    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existing = await tx.select().from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Staff user not found");
      const current = existing[0];

      if (current.role === "SUPER_ADMIN" && current.isActive) {
        const [{ count }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(staffUsers)
          .where(
            and(
              eq(staffUsers.role, "SUPER_ADMIN"),
              eq(staffUsers.isActive, true),
              ne(staffUsers.id, id)
            )
          );
        if (count === 0) {
          throw new HttpError(409, "Cannot delete the last active SUPER_ADMIN account");
        }
      }

      await tx.delete(staffSessions).where(eq(staffSessions.staffUserId, id));

      try {
        await tx.delete(staffUsers).where(eq(staffUsers.id, id));
      } catch (err) {
        const pgCode =
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code?: unknown }).code)
            : undefined;
        if (pgCode === "23503") {
          throw new HttpError(
            409,
            "Cannot permanently delete a staff user with existing parish records; deactivate the account instead."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "staff_users",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...current,
          isActive: false,
          updatedAt: now.toISOString(),
          createdAt: current.createdAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "STAFF_USER_DELETED",
        entityType: "staff_users",
        entityId: id,
        beforeState: {
          email: current.email,
          fullName: current.fullName,
          role: current.role,
          ministryId: current.ministryId,
          isActive: current.isActive,
        },
        afterState: null,
        originNode,
      });
    });

    return jsonOk({ ok: true, deletedId: id });
  } catch (err) {
    return jsonError(err);
  }
}
