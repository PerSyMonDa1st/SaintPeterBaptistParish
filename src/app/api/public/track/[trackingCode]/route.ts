import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { facilities } from "@/db/schema/base-lookup";
import { facilityReservations } from "@/db/schema/facilities-registry";
import { donations, funds, officialReceipts, pledges } from "@/db/schema/finance";
import { massIntentions } from "@/db/schema/masses";
import { sacramentalRequests } from "@/db/schema/sacraments";
import {
  LOCALE_COOKIE_NAME,
  formatStatusLabel,
  getDictionary,
  interpolate,
  localizeFacilityName,
  localizeFundName,
  resolveLocale,
} from "@/i18n";
import { getEnv } from "@/lib/env";
import { formatPhp } from "@/lib/finance/centavos";
import { HttpError, jsonError, jsonOk } from "@/lib/http";
import { generateMariBankQrPresentation } from "@/lib/payments/maribank-email";
import { expireStaleMariBankSessions } from "@/lib/payments/settlement";

async function buildMariBankPaymentView(donation: typeof donations.$inferSelect) {
  if (
    donation.channel !== "MARIBANK_QRPH" ||
    (donation.status !== "PENDING_PAYMENT" && donation.status !== "EXPIRED")
  ) {
    return null;
  }
  const env = getEnv();
  const qr =
    donation.status === "PENDING_PAYMENT"
      ? await generateMariBankQrPresentation(donation.amountCentavos, env.MARIBANK_QRPH_BASE_PAYLOAD)
      : { qrDataUrl: null, qrImageUrl: "/images/maribank-qr.png", isDynamicQr: false };

  return {
    donationId: donation.id,
    channel: donation.channel,
    status: donation.status,
    baseAmountCentavos: donation.baseAmountCentavos ?? donation.amountCentavos,
    amountCentavos: donation.amountCentavos,
    expiresAt: donation.expiresAt ? donation.expiresAt.toISOString() : null,
    canClaimByReference: true,
    ...qr,
    accountLast4: env.MARIBANK_ACCOUNT_LAST4,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ trackingCode: string }> }
) {
  try {
    const locale = resolveLocale(req.cookies.get(LOCALE_COOKIE_NAME)?.value);
    const t = getDictionary(locale);
    const { trackingCode } = await context.params;
    const code = trackingCode.trim().toUpperCase();
    const db = getDb();
    const now = new Date();

    const donationRows = await db
      .select({ donation: donations, fundName: funds.name, fundCode: funds.code })
      .from(donations)
      .innerJoin(funds, eq(donations.fundId, funds.id))
      .where(eq(donations.trackingCode, code))
      .limit(1);

    if (donationRows[0]) {
      let { donation } = donationRows[0];
      const { fundName, fundCode } = donationRows[0];

      if (
        donation.channel === "MARIBANK_QRPH" &&
        donation.status === "PENDING_PAYMENT" &&
        donation.expiresAt &&
        donation.expiresAt <= now
      ) {
        await db.transaction(async (tx) => {
          await expireStaleMariBankSessions(tx, now);
        });
        const refreshed = await db
          .select()
          .from(donations)
          .where(eq(donations.id, donation.id))
          .limit(1);
        if (refreshed[0]) donation = refreshed[0];
      }

      const localizedFundName = localizeFundName(fundName, locale, fundCode);
      const channelLabels = t.trackApi.channels as Record<string, string>;
      const channelLabel =
        channelLabels[donation.channel] ?? donation.channel.replace(/_/g, " ");
      const receiptRows = await db
        .select()
        .from(officialReceipts)
        .where(and(eq(officialReceipts.sourceType, "DONATION"), eq(officialReceipts.sourceId, donation.id)))
        .limit(1);
      const payment = await buildMariBankPaymentView(donation);

      return jsonOk({
        entityType: "DONATION",
        trackingCode: donation.trackingCode,
        title: interpolate(t.trackApi.donationTitle, {
          fundName: localizedFundName,
          amount: formatPhp(donation.amountCentavos),
        }),
        status: donation.status,
        publicStatusNote:
          donation.status === "CONFIRMED"
            ? interpolate(t.trackApi.donationConfirmedNote, { channel: channelLabel })
            : interpolate(t.trackApi.currentStatusNote, {
                status: formatStatusLabel(donation.status, locale),
              }),
        submittedAt: donation.createdAt.toISOString(),
        updatedAt: donation.updatedAt.toISOString(),
        orNumber: receiptRows[0]?.orNumber ?? null,
        receiptPdfUrl: receiptRows[0]
          ? `/api/public/track/${encodeURIComponent(donation.trackingCode)}/receipt.pdf`
          : null,
        ...(payment ? { payment } : {}),
      });
    }

    const pledgeRows = await db
      .select({ pledge: pledges, fundName: funds.name, fundCode: funds.code })
      .from(pledges)
      .innerJoin(funds, eq(pledges.fundId, funds.id))
      .where(eq(pledges.trackingCode, code))
      .limit(1);

    if (pledgeRows[0]) {
      const { pledge, fundName, fundCode } = pledgeRows[0];
      const localizedFundName = localizeFundName(fundName, locale, fundCode);
      const freqLabels = t.give.form.frequencies as Record<string, string>;
      const freqLabel = freqLabels[pledge.frequency] ?? pledge.frequency;
      return jsonOk({
        entityType: "PLEDGE",
        trackingCode: pledge.trackingCode,
        title: interpolate(t.trackApi.pledgeTitle, {
          frequency: freqLabel,
          fundName: localizedFundName,
          amount: formatPhp(pledge.amountCentavos),
        }),
        status: pledge.status,
        publicStatusNote: interpolate(t.trackApi.pledgeStartsNote, {
          startDate: pledge.startDate,
        }),
        submittedAt: pledge.createdAt.toISOString(),
        updatedAt: pledge.updatedAt.toISOString(),
        receiptPdfUrl: null,
      });
    }

    const sacRows = await db
      .select()
      .from(sacramentalRequests)
      .where(eq(sacramentalRequests.trackingCode, code))
      .limit(1);
    if (sacRows[0]) {
      const s = sacRows[0];
      const sacLabels = t.common.sacraments as Record<string, string>;
      const sacLabel = sacLabels[s.sacramentType] ?? s.sacramentType;
      return jsonOk({
        entityType: "SACRAMENTAL_REQUEST",
        trackingCode: s.trackingCode,
        title: interpolate(
          s.requestKind === "BOOKING"
            ? t.trackApi.sacramentBookingTitle
            : t.trackApi.sacramentCertificateTitle,
          { sacrament: sacLabel }
        ),
        status: s.status,
        publicStatusNote:
          s.publicStatusNote ??
          interpolate(t.trackApi.currentStatusNote, {
            status: formatStatusLabel(s.status, locale),
          }),
        submittedAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        receiptPdfUrl: null,
      });
    }

    const massRows = await db
      .select()
      .from(massIntentions)
      .where(eq(massIntentions.trackingCode, code))
      .limit(1);
    if (massRows[0]) {
      let m = massRows[0];
      let linkedDonation: typeof donations.$inferSelect | null = null;
      if (m.donationId) {
        const dRows = await db
          .select()
          .from(donations)
          .where(eq(donations.id, m.donationId))
          .limit(1);
        linkedDonation = dRows[0] ?? null;

        if (
          linkedDonation &&
          linkedDonation.channel === "MARIBANK_QRPH" &&
          linkedDonation.status === "PENDING_PAYMENT" &&
          linkedDonation.expiresAt &&
          linkedDonation.expiresAt <= now
        ) {
          await db.transaction(async (tx) => {
            await expireStaleMariBankSessions(tx, now);
          });
          const [refreshedM] = await db
            .select()
            .from(massIntentions)
            .where(eq(massIntentions.id, m.id))
            .limit(1);
          const [refreshedD] = await db
            .select()
            .from(donations)
            .where(eq(donations.id, linkedDonation.id))
            .limit(1);
          if (refreshedM) m = refreshedM;
          if (refreshedD) linkedDonation = refreshedD;
        }
      }

      let receiptOrNumber: string | null = null;
      if (m.donationId) {
        const receiptRows = await db
          .select({ orNumber: officialReceipts.orNumber })
          .from(officialReceipts)
          .where(
            and(
              eq(officialReceipts.sourceType, "DONATION"),
              eq(officialReceipts.sourceId, m.donationId)
            )
          )
          .limit(1);
        receiptOrNumber = receiptRows[0]?.orNumber ?? null;
      }
      if (!receiptOrNumber) {
        const directReceiptRows = await db
          .select({ orNumber: officialReceipts.orNumber })
          .from(officialReceipts)
          .where(
            and(
              eq(officialReceipts.sourceType, "MASS_INTENTION"),
              eq(officialReceipts.sourceId, m.id)
            )
          )
          .limit(1);
        receiptOrNumber = directReceiptRows[0]?.orNumber ?? null;
      }

      const intentionCategories = t.masses.intentionCard.categories as Record<string, string>;
      const intentionLabel = intentionCategories[m.intentionType] ?? m.intentionType;
      const payment = linkedDonation ? await buildMariBankPaymentView(linkedDonation) : null;

      let publicStatusNote: string;
      if (m.status === "AWAITING_PAYMENT") {
        publicStatusNote = t.trackApi.massIntentionAwaitingPaymentNote;
      } else if (m.status === "PENDING_REVIEW") {
        publicStatusNote = t.trackApi.massIntentionPendingReviewNote;
      } else if (m.status === "PENDING_APPROVAL") {
        publicStatusNote = t.trackApi.massIntentionPendingApprovalNote;
      } else if (m.status === "CANCELLED") {
        publicStatusNote =
          m.paymentStatus === "EXPIRED"
            ? t.trackApi.massIntentionExpiredNote
            : t.trackApi.massIntentionCancelledNote;
      } else {
        publicStatusNote = interpolate(t.trackApi.massIntentionScheduledNote, {
          date: m.targetMassDate,
          time: m.targetMassTime.slice(0, 5),
        });
      }

      return jsonOk({
        entityType: "MASS_INTENTION",
        trackingCode: m.trackingCode,
        title: interpolate(t.trackApi.massIntentionTitle, {
          intentionType: intentionLabel,
          date: m.targetMassDate,
        }),
        status: m.status,
        paymentStatus: m.paymentStatus,
        publicStatusNote,
        submittedAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
        orNumber: receiptOrNumber,
        receiptPdfUrl: receiptOrNumber
          ? `/api/public/track/${encodeURIComponent(m.trackingCode)}/receipt.pdf`
          : null,
        ...(payment ? { payment } : {}),
      });
    }

    const facRows = await db
      .select({ res: facilityReservations, facName: facilities.name })
      .from(facilityReservations)
      .innerJoin(facilities, eq(facilityReservations.facilityId, facilities.id))
      .where(eq(facilityReservations.trackingCode, code))
      .limit(1);
    if (facRows[0]) {
      const { res: r, facName } = facRows[0];
      return jsonOk({
        entityType: "FACILITY_RESERVATION",
        trackingCode: r.trackingCode,
        title: interpolate(t.trackApi.facilityReservationTitle, {
          facilityName: localizeFacilityName(facName, locale),
        }),
        status: r.status,
        publicStatusNote: interpolate(t.trackApi.facilityPurposeNote, {
          purpose: r.purpose,
        }),
        submittedAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        receiptPdfUrl: null,
      });
    }

    throw new HttpError(404, t.trackApi.notFound);
  } catch (err) {
    return jsonError(err);
  }
}
