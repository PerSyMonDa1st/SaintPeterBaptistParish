import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { sacramentalCertificates } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidUuid } from "@/lib/time-slots";

const revokeSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "sacraments:revoke_cert");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid certificate ID");
    }
    const body = revokeSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    const updated = await getDb().transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(sacramentalCertificates)
        .where(eq(sacramentalCertificates.id, id))
        .limit(1);
      if (!existing[0]) throw new HttpError(404, "Certificate not found");
      if (existing[0].status === "REVOKED") {
        throw new HttpError(409, "Certificate is already revoked");
      }

      const rows = await tx
        .update(sacramentalCertificates)
        .set({
          status: "REVOKED",
          revokedBy: user.id,
          revokedReason: body.reason,
          revokedAt: now,
        })
        .where(eq(sacramentalCertificates.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "sacramental_certificates",
        entityId: id,
        operation: "STATE_TRANSITION",
        originNode,
        payload: {
          ...rows[0],
          issuedAt: rows[0].issuedAt.toISOString(),
          revokedAt: now.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "SACRAMENTAL_CERT_REVOKED",
        entityType: "sacramental_certificates",
        entityId: id,
        beforeState: { status: "VALID" },
        afterState: { status: "REVOKED" },
        reason: body.reason,
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ certificate: updated });
  } catch (err) {
    return jsonError(err);
  }
}
