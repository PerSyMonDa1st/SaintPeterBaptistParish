import { NextRequest } from "next/server";
import { desc, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { sacramentalRegisters } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { extractPgCode, HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import { emitOutboxEvent } from "@/lib/sync/outbox";
import { isValidCalendarDate } from "@/lib/time-slots";
import "@/lib/sacraments/service";

const registerSchema = z.object({
  sacramentType: z.enum(["BAPTISM", "MARRIAGE", "CONFIRMATION", "FUNERAL", "ANOINTING"]),
  bookNumber: z.string().trim().min(1).max(32),
  pageNumber: z.string().trim().min(1).max(32),
  lineNumber: z.string().trim().min(1).max(32),
  sacramentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidCalendarDate, "Invalid calendar date"),
  subjectFullName: z.string().trim().min(2).max(200),
  secondaryFullName: z.string().trim().max(200).nullable().optional(),
  celebrantName: z.string().trim().min(2).max(160),
  canonicalData: z.record(z.unknown()).default({}),
  requestId: z.string().uuid().nullable().optional(),
  parishionerId: z.string().uuid().nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireStaffCapability(req, "sacraments:register_cert");
    const q = req.nextUrl.searchParams.get("q")?.trim();
    const db = getDb();
    const rows = q
      ? await db
          .select()
          .from(sacramentalRegisters)
          .where(
            or(
              ilike(sacramentalRegisters.subjectFullName, `%${q}%`),
              ilike(sacramentalRegisters.secondaryFullName, `%${q}%`),
              ilike(sacramentalRegisters.bookNumber, `%${q}%`),
              ilike(sacramentalRegisters.celebrantName, `%${q}%`)
            )
          )
          .orderBy(desc(sacramentalRegisters.createdAt))
          .limit(50)
      : await db
          .select()
          .from(sacramentalRegisters)
          .orderBy(desc(sacramentalRegisters.createdAt))
          .limit(50);
    return jsonOk({ registers: rows });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sacraments:register_cert");
    const body = registerSchema.parse(await req.json());
    const id = uuidv7();
    const originNode = getEnv().NODE_ORIGIN;
    const now = new Date();
    const secondaryFullName = body.secondaryFullName?.trim() ? body.secondaryFullName.trim() : null;

    const row = {
      id,
      sacramentType: body.sacramentType,
      bookNumber: body.bookNumber,
      pageNumber: body.pageNumber,
      lineNumber: body.lineNumber,
      sacramentDate: body.sacramentDate,
      subjectFullName: body.subjectFullName,
      secondaryFullName,
      celebrantName: body.celebrantName,
      canonicalData: body.canonicalData,
      requestId: body.requestId ?? null,
      parishionerId: body.parishionerId ?? null,
      recordedBy: user.id,
      originNode,
      createdAt: now,
    };

    await getDb().transaction(async (tx) => {
      await tx.insert(sacramentalRegisters).values(row);
      await emitOutboxEvent(tx, {
        entityType: "sacramental_registers",
        entityId: id,
        operation: "APPEND",
        originNode,
        payload: { ...row, createdAt: now.toISOString() },
      });
      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "SACRAMENTAL_REGISTER_RECORDED",
        entityType: "sacramental_registers",
        entityId: id,
        afterState: {
          sacramentType: body.sacramentType,
          bookNumber: body.bookNumber,
          subjectFullName: body.subjectFullName,
        },
        originNode,
      });
    });

    return jsonOk({ register: row }, 201);
  } catch (err) {
    if (extractPgCode(err) === "23505") {
      return jsonError(
        new HttpError(409, "A register entry for this Sacrament, Book, Page, and Line already exists.")
      );
    }
    return jsonError(err);
  }
}
