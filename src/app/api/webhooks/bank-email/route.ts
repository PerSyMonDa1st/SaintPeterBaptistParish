import { NextRequest } from "next/server";
import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { inboundBankCredits } from "@/db/schema/finance";
import { getEnv } from "@/lib/env";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { uuidv7 } from "@/lib/ids";
import {
  parseMariBankCreditEmail,
  verifyBankEmailAuth,
  verifyBankEmailWebhookHmac,
} from "@/lib/payments/maribank-email";
import { reconcileInboundCredit } from "@/lib/payments/settlement";
import { safeRevalidatePaths } from "@/lib/revalidate";

const bankEmailPayloadSchema = z.object({
  provider: z.enum(["MARIBANK"]).default("MARIBANK"),
  messageId: z.string().trim().min(1).max(255),
  from: z.string().trim().min(3).max(320),
  subject: z.string().max(500).optional(),
  authResults: z.string().max(4000).nullable().optional(),
  bodyText: z.string().min(1).max(100_000),
  receivedAt: z.string().datetime().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const env = getEnv();
    const secret = env.BANK_EMAIL_WEBHOOK_SECRET;
    if (!secret) {
      throw new HttpError(503, "Bank email webhook is not configured (BANK_EMAIL_WEBHOOK_SECRET missing).");
    }

    const rawBody = await req.text();
    try {
      verifyBankEmailWebhookHmac(req.headers, rawBody, secret);
    } catch (err) {
      console.warn(
        "[bank-email-webhook] HMAC rejected:",
        err instanceof Error ? err.message : "unknown"
      );
      throw err;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw new HttpError(400, "Malformed JSON payload");
    }

    const body = bankEmailPayloadSchema.parse(parsedJson);

    const authCheck = verifyBankEmailAuth({
      from: body.from,
      authResults: body.authResults ?? null,
      allowedSender: env.MARIBANK_ALERT_SENDER,
      allowedDkimDomains: env.MARIBANK_DKIM_DOMAINS,
      requireDkim: env.MARIBANK_EMAIL_REQUIRE_DKIM,
    });
    if (!authCheck.ok) {
      console.warn("[bank-email-webhook] Auth rejected:", {
        reason: authCheck.reason,
        from: body.from,
        messageId: body.messageId,
        authResultsPreview: (body.authResults ?? "").slice(0, 200),
      });
      throw new HttpError(403, `Email authenticity check failed: ${authCheck.reason}`);
    }

    const parsed = parseMariBankCreditEmail(body.bodyText, env.MARIBANK_ACCOUNT_LAST4);
    if (!parsed.matched) {
      console.info("[bank-email-webhook] Email ignored:", {
        reason: parsed.reason,
        messageId: body.messageId,
        subject: body.subject ?? null,
      });
      return jsonOk({ ok: true, status: "ignored", reason: parsed.reason });
    }

    const credit = parsed.credit;
    const now = new Date();
    const receivedAt = body.receivedAt ? new Date(body.receivedAt) : now;
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60_000);
    const creditId = uuidv7();

    const outcome = await getDb().transaction(async (tx) => {
      const inserted = await tx
        .insert(inboundBankCredits)
        .values({
          id: creditId,
          provider: credit.provider,
          referenceNo: credit.referenceNo,
          emailMessageId: body.messageId,
          amountCentavos: credit.amountCentavos,
          sourceBank: credit.sourceBank,
          accountLast4: credit.accountLast4,
          transactionAt: credit.transactionAt,
          receivedAt,
          status: "UNMATCHED",
          expiresAt,
        })
        .onConflictDoNothing()
        .returning({ id: inboundBankCredits.id });

      let targetCreditId = inserted[0]?.id;
      let isDuplicate = false;

      if (!targetCreditId) {
        const existingRows = await tx
          .select()
          .from(inboundBankCredits)
          .where(
            or(
              eq(inboundBankCredits.emailMessageId, body.messageId),
              and(
                eq(inboundBankCredits.provider, credit.provider),
                eq(inboundBankCredits.referenceNo, credit.referenceNo)
              )
            )
          )
          .limit(1);
        const existing = existingRows[0];
        if (!existing) {
          return { status: "duplicate" as const };
        }
        if (existing.status === "MATCHED") {
          return { status: "duplicate" as const };
        }
        targetCreditId = existing.id;
        isDuplicate = true;
      }

      const reconciled = await reconcileInboundCredit(tx, targetCreditId, env.NODE_ORIGIN);
      return {
        status: reconciled.matched
          ? ("matched" as const)
          : isDuplicate
            ? ("duplicate_unmatched" as const)
            : ("unmatched" as const),
        orNumber: reconciled.orNumber,
        trackingCode: reconciled.trackingCode,
      };
    });

    if (outcome.status === "matched") {
      safeRevalidatePaths(["/give", "/masses", "/admin", "/admin/giving", "/admin/masses"]);
    }

    console.info("[bank-email-webhook] Processed:", {
      status: outcome.status,
      referenceNo: credit.referenceNo,
      amountCentavos: credit.amountCentavos,
      trackingCode: outcome.trackingCode ?? null,
    });

    return jsonOk({
      ok: true,
      status: outcome.status,
      referenceNo: credit.referenceNo,
      amountCentavos: credit.amountCentavos,
      ...(outcome.orNumber ? { orNumber: outcome.orNumber } : {}),
      ...(outcome.trackingCode ? { trackingCode: outcome.trackingCode } : {}),
    });
  } catch (err) {
    return jsonError(err);
  }
}
