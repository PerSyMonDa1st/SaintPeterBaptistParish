import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { sacramentalCertificates, sacramentalRegisters } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate, isValidUuid } from "@/lib/time-slots";
import "@/lib/sacraments/service";

const patchRegisterSchema = z
  .object({
    sacramentType: z.enum(["BAPTISM", "MARRIAGE", "CONFIRMATION", "FUNERAL", "ANOINTING"]).optional(),
    bookNumber: z.string().trim().min(1).max(32).optional(),
    pageNumber: z.string().trim().min(1).max(32).optional(),
    lineNumber: z.string().trim().min(1).max(32).optional(),
    sacramentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(isValidCalendarDate, "Invalid calendar date")
      .optional(),
    subjectFullName: z.string().trim().min(2).max(200).optional(),
    secondaryFullName: z.string().trim().max(200).nullable().optional(),
    celebrantName: z.string().trim().min(2).max(160).optional(),
    canonicalData: z.record(z.unknown()).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field must be provided" });

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffCapability(req, "sacraments:register_cert");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid sacramental register ID");
    }

    const rows = await getDb()
      .select()
      .from(sacramentalRegisters)
      .where(eq(sacramentalRegisters.id, id))
      .limit(1);
    if (!rows[0]) throw new HttpError(404, "Sacramental register record not found");

    return jsonOk({ register: rows[0] });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "sacraments:register_cert");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid sacramental register ID");
    }
    const body = patchRegisterSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;

    const updated = await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(sacramentalRegisters)
        .where(eq(sacramentalRegisters.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Sacramental register record not found");

      const [validCert] = await tx
        .select({ id: sacramentalCertificates.id })
        .from(sacramentalCertificates)
        .where(
          and(
            eq(sacramentalCertificates.registerId, id),
            eq(sacramentalCertificates.status, "VALID")
          )
        )
        .limit(1);
      if (validCert) {
        if (!hasCapability(user.role, "sacraments:revoke_cert")) {
          throw new HttpError(
            403,
            "Cannot modify a register entry with active VALID certificates without sacraments:revoke_cert permission."
          );
        }
        throw new HttpError(
          409,
          "Cannot modify a register entry while VALID certificates are issued against it. Revoke active certificates first."
        );
      }

      const secondaryFullName =
        body.secondaryFullName !== undefined
          ? body.secondaryFullName?.trim()
            ? body.secondaryFullName.trim()
            : null
          : existing.secondaryFullName;

      const rows = await tx
        .update(sacramentalRegisters)
        .set({
          sacramentType: body.sacramentType ?? existing.sacramentType,
          bookNumber: body.bookNumber ?? existing.bookNumber,
          pageNumber: body.pageNumber ?? existing.pageNumber,
          lineNumber: body.lineNumber ?? existing.lineNumber,
          sacramentDate: body.sacramentDate ?? existing.sacramentDate,
          subjectFullName: body.subjectFullName ?? existing.subjectFullName,
          secondaryFullName,
          celebrantName: body.celebrantName ?? existing.celebrantName,
          canonicalData: body.canonicalData ?? existing.canonicalData,
        })
        .where(eq(sacramentalRegisters.id, id))
        .returning();

      await emitOutboxEvent(tx, {
        entityType: "sacramental_registers",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          ...rows[0],
          createdAt: rows[0].createdAt.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "SACRAMENTAL_REGISTER_UPDATED",
        entityType: "sacramental_registers",
        entityId: id,
        beforeState: {
          sacramentType: existing.sacramentType,
          bookNumber: existing.bookNumber,
          pageNumber: existing.pageNumber,
          lineNumber: existing.lineNumber,
          subjectFullName: existing.subjectFullName,
          secondaryFullName: existing.secondaryFullName,
          celebrantName: existing.celebrantName,
        },
        afterState: {
          sacramentType: rows[0].sacramentType,
          bookNumber: rows[0].bookNumber,
          pageNumber: rows[0].pageNumber,
          lineNumber: rows[0].lineNumber,
          subjectFullName: rows[0].subjectFullName,
          secondaryFullName: rows[0].secondaryFullName,
          celebrantName: rows[0].celebrantName,
        },
        originNode,
      });

      return rows[0];
    });

    return jsonOk({ register: updated });
  } catch (err) {
    if (extractPgCode(err) === "23505") {
      return jsonError(
        new HttpError(409, "A register entry for this Sacrament, Book, Page, and Line already exists.")
      );
    }
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "sacraments:register_cert");
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      throw new HttpError(400, "Invalid sacramental register ID");
    }
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();

    await getDb().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(sacramentalRegisters)
        .where(eq(sacramentalRegisters.id, id))
        .limit(1);
      const existing = existingRows[0];
      if (!existing) throw new HttpError(404, "Sacramental register record not found");

      const [validCert] = await tx
        .select({ id: sacramentalCertificates.id })
        .from(sacramentalCertificates)
        .where(
          and(
            eq(sacramentalCertificates.registerId, id),
            eq(sacramentalCertificates.status, "VALID")
          )
        )
        .limit(1);
      if (validCert) {
        if (!hasCapability(user.role, "sacraments:revoke_cert")) {
          throw new HttpError(
            403,
            "Cannot modify a register entry with active VALID certificates without sacraments:revoke_cert permission."
          );
        }
        throw new HttpError(
          409,
          "Cannot modify a register entry while VALID certificates are issued against it. Revoke active certificates first."
        );
      }

      const issuedCert = await tx
        .select({ id: sacramentalCertificates.id })
        .from(sacramentalCertificates)
        .where(eq(sacramentalCertificates.registerId, id))
        .limit(1);
      if (issuedCert[0]) {
        throw new HttpError(
          409,
          "Cannot delete register entry because sacramental certificates have been issued from it. Revoke issued certificates instead and retain the canonical record."
        );
      }

      try {
        await tx.delete(sacramentalRegisters).where(eq(sacramentalRegisters.id, id));
      } catch (err) {
        if (extractPgCode(err) === "23503") {
          throw new HttpError(
            409,
            "Cannot delete register entry because sacramental certificates or attachments reference it."
          );
        }
        throw err;
      }

      await emitOutboxEvent(tx, {
        entityType: "sacramental_registers",
        entityId: id,
        operation: "UPSERT",
        originNode,
        payload: {
          id,
          _deleted: true,
          updatedAt: now.toISOString(),
        },
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "SACRAMENTAL_REGISTER_DELETED",
        entityType: "sacramental_registers",
        entityId: id,
        beforeState: {
          sacramentType: existing.sacramentType,
          bookNumber: existing.bookNumber,
          pageNumber: existing.pageNumber,
          lineNumber: existing.lineNumber,
          subjectFullName: existing.subjectFullName,
        },
        originNode,
      });
    });

    return jsonOk({ deleted: true, id });
  } catch (err) {
    return jsonError(err);
  }
}
