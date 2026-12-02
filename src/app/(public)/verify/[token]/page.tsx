import { ArrowRight, QrCode } from "lucide-react";
import Link from "next/link";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";
import { Card, StatusBadge } from "@/components/ui/card";
import { lookupVerificationToken } from "@/lib/verify-lookup";

export const dynamic = "force-dynamic";

export default async function VerifyDocumentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let result: Awaited<ReturnType<typeof lookupVerificationToken>> | null = null;
  let error: string | null = null;

  try {
    result = await lookupVerificationToken(decodeURIComponent(token));
    if (!result) error = "Document not found";
  } catch (err) {
    error = err instanceof Error ? err.message : "Invalid verification token";
  }

  return (
    <div>
      <PublicPageHero
        eyebrow="Document Verification"
        title="Parish Document QR Verification"
        description="Confirm the authenticity and current validity of San Pedro Bautista Parish Official Receipts and Sacramental Certificates."
        image="/images/chapel-evening.jpg"
        imageAlt="Candlelit sanctuary chapel at dusk"
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <InView className="lg:col-span-8">
            <Card
              eyebrow="Registry Record"
              title="Verification Record"
              subtitle="Official parish document verification lookup."
              action={<ParishEmblem className="h-8 w-8 text-umber" />}
            >
              {error || !result ? (
                <div className="rounded-2xl border border-crimson/25 bg-crimson-wash p-5 text-sm text-crimson-deep">
                  {error ?? "Unable to verify this document."}
                </div>
              ) : (
                <dl className="divide-y divide-parchment text-sm">
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">Status</dt>
                    <dd>
                      <StatusBadge status={result.status} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">Document Type</dt>
                    <dd className="font-semibold text-ink">
                      {result.documentType.replace(/_/g, " ")}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">Document No.</dt>
                    <dd className="tabular-nums font-semibold tracking-wide text-ink">
                      {result.documentNumber}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-4">
                    <dt className="font-medium text-muted-stone">Issued (PHT)</dt>
                    <dd className="tabular-nums text-ink">{result.issuedAtPht}</dd>
                  </div>
                  {result.statusChangedAtPht && (
                    <div className="flex items-center justify-between py-4 text-crimson-deep">
                      <dt className="font-medium">Status Changed (PHT)</dt>
                      <dd className="tabular-nums font-medium">{result.statusChangedAtPht}</dd>
                    </div>
                  )}
                  {Object.entries(result.summary).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between py-4">
                      <dt className="font-medium capitalize text-muted-stone">
                        {k.replace(/([A-Z])/g, " $1")}
                      </dt>
                      <dd className="tabular-nums text-right text-ink">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
          </InView>

          <InView className="lg:col-span-4">
            <aside className="space-y-4 rounded-3xl border border-chiseled bg-travertine p-6 sm:p-8">
              <div className="flex items-center gap-2 text-xs font-semibold text-olive">
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>QR Authenticity Check</span>
              </div>
              <h2 className="font-serif text-2xl font-normal text-ink">
                Official Parish Records
              </h2>
              <p className="text-xs leading-relaxed text-muted-stone">
                Official Receipts and Sacramental Certificates reflect live void or revocation status directly from the parish ledger.
              </p>
              <Link
                href="/track"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink"
              >
                <span>Look up a request tracking code</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </aside>
          </InView>
        </div>
      </div>
    </div>
  );
}
