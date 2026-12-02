import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { documentAttachments } from "@/db/schema/documents-notifications";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { headObjectExists } from "@/lib/storage/s3";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { verifySyncRequestHeaders } from "@/lib/sync/hmac";

const ackSchema = z.object({
  attachmentId: z.string().uuid(),
  side: z.enum(["cloud", "local"]),
  sha256Hex: z.string().length(64),
});

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    verifySyncRequestHeaders(req.headers, "POST", req.nextUrl.pathname, rawBody);
    const body = ackSchema.parse(JSON.parse(rawBody));

    const db = getDb();
    const rows = await db
      .select()
      .from(documentAttachments)
      .where(eq(documentAttachments.id, body.attachmentId))
      .limit(1);
    const att = rows[0];
    if (!att) throw new HttpError(404, "Attachment not found");
    if (att.sha256Hex !== body.sha256Hex) {
      throw new HttpError(400, "SHA-256 checksum mismatch");
    }

    if (body.side === "cloud") {
      const exists = await headObjectExists(att.storageKey);
      if (!exists) throw new HttpError(400, "Blob not found in cloud storage");
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(documentAttachments)
        .set(body.side === "cloud" ? { cloudSyncedAt: now } : { localSyncedAt: now })
        .where(eq(documentAttachments.id, att.id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "document_attachments",
        entityId: att.id,
        operation: "UPSERT",
        originNode: "cloud",
        payload: {
          ...updated[0],
          localSyncedAt: updated[0].localSyncedAt?.toISOString() ?? null,
          cloudSyncedAt: updated[0].cloudSyncedAt?.toISOString() ?? null,
          createdAt: updated[0].createdAt.toISOString(),
        },
      });
    });

    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
