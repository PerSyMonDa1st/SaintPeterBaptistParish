import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { documentAttachments } from "@/db/schema/documents-notifications";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { createPresignedBlobUrl } from "@/lib/storage/s3";
import { verifySyncRequestHeaders } from "@/lib/sync/hmac";

const presignSchema = z.object({
  attachmentId: z.string().uuid(),
  direction: z.enum(["UPLOAD", "DOWNLOAD"]),
});

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    verifySyncRequestHeaders(req.headers, "POST", req.nextUrl.pathname, rawBody);
    const body = presignSchema.parse(JSON.parse(rawBody));

    const rows = await getDb()
      .select()
      .from(documentAttachments)
      .where(eq(documentAttachments.id, body.attachmentId))
      .limit(1);
    const att = rows[0];
    if (!att) throw new HttpError(404, "Attachment record not found");

    const presignedUrl = await createPresignedBlobUrl(att.storageKey, body.direction, 300);
    return jsonOk({
      presignedUrl,
      storageKey: att.storageKey,
      expectedSha256Hex: att.sha256Hex,
    });
  } catch (err) {
    return jsonError(err);
  }
}
