import { NextRequest } from "next/server";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { families } from "@/db/schema/facilities-registry";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import "@/lib/facilities/sync-applier";

const familySchema = z.object({
  familyName: z.string().trim().min(2).max(160),
  address: z.string().trim().max(500).nullable().optional(),
  barangayZone: z.string().trim().max(80).nullable().optional(),
  primaryPhone: z.string().trim().max(40).nullable().optional(),
  primaryEmail: z.union([z.string().trim().max(255).email(), z.literal(""), z.null()]).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "registry:read");
    const rows = await getDb().select().from(families).orderBy(asc(families.familyName)).limit(200);
    return jsonOk({
      families: rows,
      canManage: hasCapability(user.role, "registry:manage"),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "registry:manage");
    const body = familySchema.parse(await req.json());
    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const row = {
      id,
      familyName: body.familyName,
      address: body.address?.trim() ? body.address.trim() : null,
      barangayZone: body.barangayZone?.trim() ? body.barangayZone.trim() : null,
      primaryPhone: body.primaryPhone?.trim() ? body.primaryPhone.trim() : null,
      primaryEmail: body.primaryEmail?.trim() ? body.primaryEmail.trim() : null,
      notes: body.notes?.trim() ? body.notes.trim() : null,
      originNode,
      updatedAt: now,
      createdAt: now,
    };

    await getDb().transaction(async (tx) => {
      await tx.insert(families).values(row);
      await emitOutboxEvent(tx, {
        entityType: "families",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: { ...row, updatedAt: now.toISOString(), createdAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "FAMILY_CREATED",
        entityType: "families",
        entityId: id,
        afterState: { familyName: body.familyName },
        originNode,
      });
    });

    return jsonOk({ family: row }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
