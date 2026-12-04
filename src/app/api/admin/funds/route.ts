import { NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { funds } from "@/db/schema/finance";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { MAX_CENTAVOS } from "@/lib/finance/centavos";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";

const createFundSchema = z.object({
  code: z.string().trim().min(2).max(32).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).nullable().optional(),
  goalCentavos: z.number().int().positive().max(MAX_CENTAVOS).nullable().optional(),
  isPublicGivingEnabled: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

const patchFundSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  goalCentavos: z.number().int().positive().max(MAX_CENTAVOS).nullable().optional(),
  isPublicGivingEnabled: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "funds:read");
    const rows = await getDb().select().from(funds).orderBy(asc(funds.name));
    return jsonOk({ funds: rows });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "funds:manage");
    const body = createFundSchema.parse(await req.json());
    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const row = {
      id,
      code: body.code,
      name: body.name,
      description: body.description ?? null,
      goalCentavos: body.goalCentavos ?? null,
      isPublicGivingEnabled: body.isPublicGivingEnabled,
      isActive: body.isActive,
      originNode,
      updatedAt: now,
    };

    await getDb().transaction(async (tx) => {
      await tx.insert(funds).values(row);
      await emitOutboxEvent(tx, {
        entityType: "funds",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...row, updatedAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FUND_CREATED",
        entityType: "funds",
        entityId: id,
        afterState: row,
        originNode,
      });
    });

    return jsonOk({ fund: row }, 201);
  } catch (err) {
    if (extractPgCode(err) === "23505") {
      return jsonError(new HttpError(409, "A fund with this code already exists."));
    }
    return jsonError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "funds:manage");
    const body = patchFundSchema.parse(await req.json());
    const db = getDb();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const existing = await tx.select().from(funds).where(eq(funds.id, body.id)).limit(1);
      if (!existing[0]) throw new HttpError(404, "Fund not found");

      const nextValues = {
        name: body.name ?? existing[0].name,
        description: body.description !== undefined ? body.description : existing[0].description,
        goalCentavos: body.goalCentavos !== undefined ? body.goalCentavos : existing[0].goalCentavos,
        isPublicGivingEnabled: body.isPublicGivingEnabled ?? existing[0].isPublicGivingEnabled,
        isActive: body.isActive ?? existing[0].isActive,
        updatedAt: now,
      };

      const rows = await tx
        .update(funds)
        .set(nextValues)
        .where(eq(funds.id, body.id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "funds",
        entityId: body.id,
        operation: "UPSERT",
        originNode,
        payload: { ...rows[0], updatedAt: now.toISOString() },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FUND_UPDATED",
        entityType: "funds",
        entityId: body.id,
        beforeState: existing[0],
        afterState: rows[0],
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ fund: updated });
  } catch (err) {
    return jsonError(err);
  }
}
