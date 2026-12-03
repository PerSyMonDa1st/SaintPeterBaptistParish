"use client";

import { ArrowUpRight, Lock, Plus, ScrollText } from "lucide-react";
import { useState } from "react";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  AnimatedBackground,
  InView,
  Magnetic,
  TransitionPanel,
} from "@/components/motion-primitives";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { useTranslations } from "@/i18n/context";
import { interpolate } from "@/i18n/format";
import { cn } from "@/lib/utils";

const SACRAMENTS = ["BAPTISM", "MARRIAGE", "CONFIRMATION", "FUNERAL", "ANOINTING"] as const;
const MAX_ATTACHMENT_MB = Number(process.env.NEXT_PUBLIC_MAX_ATTACHMENT_MB) || 10;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

export default function PublicSacramentsPage() {
  const t = useTranslations();
  const toast = useToast();
  const sacramentLabels = t.common.sacraments;
  const requirementsHint = t.sacraments.form.requirementsHint;
  const [requestKind, setRequestKind] = useState<"BOOKING" | "CERTIFICATE_COPY">("BOOKING");
  const [sacramentType, setSacramentType] = useState<(typeof SACRAMENTS)[number]>("BAPTISM");
  const [applicantName, setApplicantName] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [candidateName, setCandidateName] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("10:00");
  const [purpose, setPurpose] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [trackingCode, setTrackingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTrackingCode(null);

    if (file && file.size > MAX_ATTACHMENT_BYTES) {
      setError(
        interpolate(t.sacraments.form.fileTooLarge, { maxMb: MAX_ATTACHMENT_MB })
      );
      return;
    }

    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.set("requestKind", requestKind);
      fd.set("sacramentType", sacramentType);
      fd.set("applicantName", applicantName);
      if (applicantEmail) fd.set("applicantEmail", applicantEmail);
      fd.set("applicantPhone", applicantPhone);
      fd.set(
        "subjectDetails",
        JSON.stringify({
          candidateName,
          purpose: purpose || undefined,
        })
      );

      if (requestKind === "BOOKING" && preferredDate) {
        const start = new Date(`${preferredDate}T${preferredTime}:00+08:00`);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        fd.set("preferredStartIso", start.toISOString());
        fd.set("preferredEndIso", end.toISOString());
      }

      if (file) {
        fd.append("documents", file);
        fd.append("documentLabels", `${sacramentType}_REQUIREMENT`);
      }

      const res = await fetch("/api/public/sacraments/requests", { method: "POST", body: fd });
      const data = (await res.json()) as { trackingCode?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? t.sacraments.form.submitFailed);
      setTrackingCode(data.trackingCode ?? null);
      if (data.trackingCode) {
        toast.success(
          interpolate(t.sacraments.form.toastSubmitted, { code: data.trackingCode })
        );
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : t.sacraments.form.requestFailed;
      setError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PublicPageHero
        eyebrow={t.sacraments.hero.eyebrow}
        title={t.sacraments.hero.title}
        description={t.sacraments.hero.description}
        image="/images/hero-sanctuary.jpg"
        imageAlt={t.sacraments.hero.imageAlt}
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <InView className="lg:col-span-8">
            <Card
              eyebrow={t.sacraments.form.eyebrow}
              title={t.sacraments.form.title}
              subtitle={t.sacraments.form.subtitle}
            >
              <form onSubmit={handleSubmit} className="space-y-6 text-sm">
                <div>
                  <label className="mb-2.5 block text-xs font-semibold text-ink-secondary">
                    {t.sacraments.form.requestTypeLabel}
                  </label>
                  <div className="inline-flex w-full flex-wrap gap-1.5 rounded-2xl border border-chiseled bg-travertine p-1.5 sm:w-auto">
                    <AnimatedBackground
                      value={requestKind}
                      onValueChange={(val) => {
                        if (val === "BOOKING" || val === "CERTIFICATE_COPY") {
                          setRequestKind(val);
                        }
                      }}
                      className="rounded-xl bg-umber shadow-xs"
                      transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
                    >
                      <button
                        type="button"
                        data-id="BOOKING"
                        className={cn(
                          "flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors sm:flex-none",
                          requestKind === "BOOKING"
                            ? "text-walnut-ink"
                            : "text-muted-stone hover:text-ink"
                        )}
                      >
                        {t.sacraments.form.scheduleSacrament}
                      </button>
                      <button
                        type="button"
                        data-id="CERTIFICATE_COPY"
                        className={cn(
                          "flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors sm:flex-none",
                          requestKind === "CERTIFICATE_COPY"
                            ? "text-walnut-ink"
                            : "text-muted-stone hover:text-ink"
                        )}
                      >
                        <span className="whitespace-nowrap">
                          {t.sacraments.form.requestCertificate}
                        </span>
                      </button>
                    </AnimatedBackground>
                  </div>
                </div>

                <div>
                  <label className="mb-2.5 block text-xs font-semibold text-ink-secondary">
                    {t.sacraments.form.sacramentLabel}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <AnimatedBackground
                      value={sacramentType}
                      onValueChange={(val) => {
                        if (SACRAMENTS.includes(val as (typeof SACRAMENTS)[number])) {
                          setSacramentType(val as (typeof SACRAMENTS)[number]);
                        }
                      }}
                      className="rounded-full bg-umber"
                      transition={{ type: "spring", bounce: 0.1, duration: 0.14 }}
                    >
                      {SACRAMENTS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          data-id={s}
                          className={cn(
                            "whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
                            sacramentType === s
                              ? "border-transparent text-walnut-ink"
                              : "border-chiseled bg-limestone text-muted-stone hover:border-brass hover:text-ink"
                          )}
                        >
                          {sacramentLabels[s]}
                        </button>
                      ))}
                    </AnimatedBackground>
                  </div>
                </div>

                <div className="rounded-2xl border border-brass/30 bg-brass-wash p-4 text-xs leading-relaxed text-brass-deep">
                  <strong className="font-semibold">
                    {interpolate(t.sacraments.form.checklistPrefix, {
                      sacrament: sacramentLabels[sacramentType],
                    })}
                  </strong>{" "}
                  {requirementsHint[sacramentType]}
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="sac-applicant-name" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.sacraments.form.applicantNameLabel}
                    </label>
                    <input
                      id="sac-applicant-name"
                      type="text"
                      required
                      placeholder={t.sacraments.form.applicantNamePlaceholder}
                      value={applicantName}
                      onChange={(e) => setApplicantName(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="sac-phone" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.sacraments.form.phoneLabel}
                    </label>
                    <input
                      id="sac-phone"
                      type="text"
                      required
                      placeholder={t.sacraments.form.phonePlaceholder}
                      value={applicantPhone}
                      onChange={(e) => setApplicantPhone(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="sac-email" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.sacraments.form.emailLabel}
                    </label>
                    <input
                      id="sac-email"
                      type="email"
                      placeholder={t.sacraments.form.emailPlaceholder}
                      value={applicantEmail}
                      onChange={(e) => setApplicantEmail(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="sac-candidate" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.sacraments.form.candidateLabel}
                    </label>
                    <input
                      id="sac-candidate"
                      type="text"
                      required
                      placeholder={t.sacraments.form.candidatePlaceholder}
                      value={candidateName}
                      onChange={(e) => setCandidateName(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                </div>

                <TransitionPanel activeIndex={requestKind === "BOOKING" ? 0 : 1}>
                  <div className="rounded-2xl border border-parchment bg-limestone p-5">
                    <label className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.sacraments.form.preferredDateTimeLabel}
                    </label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <input
                        type="date"
                        aria-label={t.sacraments.form.preferredDateAria}
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="w-full rounded-xl border px-4 py-3"
                      />
                      <input
                        type="time"
                        aria-label={t.sacraments.form.preferredTimeAria}
                        value={preferredTime}
                        onChange={(e) => setPreferredTime(e.target.value)}
                        className="w-full rounded-xl border px-4 py-3"
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-parchment bg-limestone p-5">
                    <label htmlFor="sac-purpose" className="mb-2 block text-xs font-semibold text-ink-secondary">
                      {t.sacraments.form.certificatePurposeLabel}
                    </label>
                    <input
                      id="sac-purpose"
                      type="text"
                      placeholder={t.sacraments.form.certificatePurposePlaceholder}
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      className="w-full rounded-xl border px-4 py-3"
                    />
                  </div>
                </TransitionPanel>

                <div className="rounded-2xl border border-parchment bg-limestone p-5">
                  <label htmlFor="sac-doc" className="mb-2 block text-xs font-semibold text-ink-secondary">
                    {interpolate(t.sacraments.form.uploadLabel, { maxMb: MAX_ATTACHMENT_MB })}
                  </label>
                  <input
                    id="sac-doc"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="mt-1 w-full text-xs text-muted-stone file:mr-3 file:rounded-full file:border file:border-chiseled file:bg-paper file:px-4 file:py-2 file:text-xs file:font-semibold file:text-umber"
                  />
                </div>

                {error && (
                  <p role="alert" className="rounded-2xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
                    {error}
                  </p>
                )}

                {trackingCode && (
                  <div className="rounded-2xl border border-olive/25 bg-olive-wash p-5 text-olive">
                    <p className="font-semibold">{t.sacraments.form.submittedTitle}</p>
                    <p className="mt-1 text-xs">
                      {t.sacraments.form.trackingCodeLabel}{" "}
                      <span className="font-mono font-semibold">{trackingCode}</span>
                    </p>
                    <a
                      href={`/track?code=${encodeURIComponent(trackingCode)}`}
                      className="mt-2 inline-block text-xs font-semibold underline"
                    >
                      {t.sacraments.form.trackRequestLink}
                    </a>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-parchment pt-5">
                  <span className="inline-flex items-center gap-2 text-xs text-muted-stone">
                    <Lock className="h-3.5 w-3.5 text-olive" aria-hidden="true" />
                    {t.sacraments.form.encryptionNote}
                  </span>
                  <Magnetic intensity={0.14} range={84}>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-7 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
                    >
                      {submitting && <Spinner className="h-4 w-4" />}
                      <span>
                        {submitting
                          ? file
                            ? t.sacraments.form.uploading
                            : t.sacraments.form.sending
                          : t.sacraments.form.submit}
                      </span>
                      {!submitting && <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </Magnetic>
                </div>
              </form>
            </Card>
          </InView>

          <InView className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
            <aside className="rounded-3xl border border-chiseled bg-travertine p-6 sm:p-8">
              <div className="flex items-center gap-2 text-xs font-semibold text-olive">
                <ScrollText className="h-4 w-4" aria-hidden="true" />
                <span>{t.sacraments.checklistSidebar.badge}</span>
              </div>
              <h2 className="mt-2 font-serif text-2xl font-normal text-ink">
                {t.sacraments.checklistSidebar.title}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-muted-stone">
                {t.sacraments.checklistSidebar.body}
              </p>

              <Accordion
                defaultValue={sacramentType}
                className="mt-5 divide-y divide-chiseled border-t border-chiseled"
              >
                {SACRAMENTS.map((item) => (
                  <AccordionItem key={item} value={item}>
                    <AccordionTrigger className="py-3.5 text-left transition-colors hover:text-umber">
                      <span className="pr-4 font-serif text-base font-medium text-ink">
                        {sacramentLabels[item]}
                      </span>
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-chiseled bg-paper text-umber transition-transform duration-300 group-data-[expanded]:rotate-45 group-data-[expanded]:border-umber group-data-[expanded]:bg-umber group-data-[expanded]:text-walnut-ink">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </AccordionTrigger>
                    <AccordionContent>
                      <p className="pb-4 pr-4 text-xs leading-relaxed text-muted-stone">
                        {requirementsHint[item]}
                      </p>
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </aside>
          </InView>
        </div>
      </div>
    </div>
  );
}
