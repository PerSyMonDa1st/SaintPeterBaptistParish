import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { requireStaffCapability } from "@/lib/auth/rbac";
import { voidOfficialReceipt } from "@/lib/finance/voids";
import { HttpError, jsonError, jsonOk } from "@/lib/http";

const idParamSchema = z.string().uuid("Invalid receipt ID");

const voidSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireStaffCapability(req, "receipts:void");
    const { id: rawId } = await context.params;
    const parsedId = idParamSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new HttpError(400, "Invalid receipt ID");
    }
    const id = parsedId.data;
    const body = voidSchema.parse(await req.json());

    const voidRecord = await getDb().transaction((tx) =>
      voidOfficialReceipt(tx, {
        officialReceiptId: id,
        voidedBy: user.id,
        actorRole: user.role,
        reason: body.reason,
      })
    );

    return jsonOk({ ok: true, voidRecord });
  } catch (err) {
    return jsonError(err);
  }
}
