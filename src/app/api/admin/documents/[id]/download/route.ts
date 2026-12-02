import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documentAttachments } from "@/db/schema/documents-notifications";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffUser } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError } from "@/lib/http";
import { readDecryptedAttachment } from "@/lib/storage/attachments";
import { isValidUuid } from "@/lib/time-slots";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffUser(req);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid document ID.");
    }
    const db = getDb();

    const rows = await db
      .select()
      .from(documentAttachments)
      .where(eq(documentAttachments.id, id))
      .limit(1);
    const att = rows[0];
    if (!att) throw new HttpError(404, "Document not found");

    if (att.sensitivity === "CONFIDENTIAL") {
      if (!hasCapability(user.role, "sacraments:confidential_docs")) {
        throw new HttpError(403, "Role not permitted to access confidential sacramental documents");
      }
    } else if (!hasCapability(user.role, "giving:read")) {
      throw new HttpError(403, "Role not permitted to download this attachment");
    }

    const file = await readDecryptedAttachment(db, id);
    await writeAuditLog(db, {
      actorId: user.id,
      actorRole: user.role,
      action: "DOCUMENT_DOWNLOADED",
      entityType: "document_attachments",
      entityId: id,
      afterState: { sensitivity: att.sensitivity, ownerEntityType: att.ownerEntityType },
      originNode: getEnv().NODE_ORIGIN,
    });

    const safeFilename = file.filename.replace(/["\\\r\n]/g, "_");
    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename="${safeFilename}"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
