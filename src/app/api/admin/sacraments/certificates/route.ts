import { NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { sacramentalCertificates, sacramentalRegisters } from "@/db/schema/sacraments";
import { writeAuditLog } from "@/lib/audit";
import { hasCapability, requireStaffCapability } from "@/lib/auth/rbac";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { issueSacramentalCertificate } from "@/lib/sacraments/service";

const issueCertSchema = z.object({
  registerId: z.string().uuid(),
  purpose: z.string().trim().min(3).max(160),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sacraments:register_cert");
    const rows = await getDb()
      .select({
        cert: sacramentalCertificates,
        subjectFullName: sacramentalRegisters.subjectFullName,
        sacramentType: sacramentalRegisters.sacramentType,
      })
      .from(sacramentalCertificates)
      .innerJoin(sacramentalRegisters, eq(sacramentalCertificates.registerId, sacramentalRegisters.id))
      .orderBy(desc(sacramentalCertificates.issuedAt))
      .limit(50);
    return jsonOk({
      certificates: rows,
      canRevokeCert: hasCapability(user.role, "sacraments:revoke_cert"),
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireStaffCapability(req, "sacraments:register_cert");
    const body = issueCertSchema.parse(await req.json());
    const originNode = getEnv().NODE_ORIGIN;

    const cert = await getDb().transaction(async (tx) => {
      const reg = await tx
        .select()
        .from(sacramentalRegisters)
        .where(eq(sacramentalRegisters.id, body.registerId))
        .limit(1);
      if (!reg[0]) throw new HttpError(404, "Sacramental register record not found");

      const issued = await issueSacramentalCertificate(tx, {
        registerId: body.registerId,
        purpose: body.purpose,
        issuedBy: user.id,
        originNode,
      });

      await writeAuditLog(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: "SACRAMENTAL_CERT_ISSUED",
        entityType: "sacramental_certificates",
        entityId: issued.id,
        afterState: {
          certificateNumber: issued.certificateNumber,
          registerId: body.registerId,
          purpose: body.purpose,
        },
        originNode,
      });

      return issued;
    });

    return jsonOk(
      {
        certificate: cert,
        certificatePdfUrl: `/api/admin/sacraments/certificates/${cert.id}/pdf`,
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
