"use client";

import { ArrowUpRight, Lock, Plus, ScrollText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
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
import {
  FileDropzone,
  FormAlert,
  FormField,
  FormSection,
  Input,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { localizePath } from "@/i18n/config";
import { useLocale } from "@/i18n/context";
import { interpolate } from "@/i18n/format";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isDateNotInPast,
  isValidApproxYear,
  isValidEmail,
  isValidIsoDate,
  isValidPersonName,
  isValidPhone,
  isValidTimeHhMm,
  parseApiFormError,
  sanitizePhMobileInput,
  validateAttachmentFile,
} from "@/lib/form-validation";
import { phtDateTimeToIso, todayPhtDateString } from "@/lib/time-slots";
import { cn } from "@/lib/utils";

const BOOKING_SACRAMENTS = [
  "BAPTISM",
  "MARRIAGE",
  "CONFIRMATION",
  "FUNERAL",
  "ANOINTING",
] as const;

const CERTIFICATE_SACRAMENTS = [
  "BAPTISM",
  "CONFIRMATION",
  "MARRIAGE",
  "FUNERAL",
] as const;

type BookingSacrament = (typeof BOOKING_SACRAMENTS)[number];
type CertificateSacrament = (typeof CERTIFICATE_SACRAMENTS)[number];

const MAX_ATTACHMENT_MB = Number(process.env.NEXT_PUBLIC_MAX_ATTACHMENT_MB) || 10;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

type SacramentField =
  | "applicantName"
  | "applicantPhone"
  | "applicantEmail"
  | "candidateName"
  | "preferredDate"
  | "preferredTime"
  | "purpose"
  | "approxYear"
  | "file";

export function SacramentsClient() {
  const { locale, t } = useLocale();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement | null>(null);
  const sacramentLabels = t.common.sacraments;
  const requirementsHint = t.sacraments.form.requirementsHint;
  const todayPht = todayPhtDateString();
  const currentYear = Number(todayPht.slice(0, 4)) || new Date().getFullYear();

  const [requestKind, setRequestKind] = useState<"BOOKING" | "CERTIFICATE_COPY">("BOOKING");
  const [sacramentType, setSacramentType] = useState<BookingSacrament>("BAPTISM");
  const [applicantName, setApplicantName] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [candidateName, setCandidateName] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("10:00");
  const [purpose, setPurpose] = useState("");
  const [approxYear, setApproxYear] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [trackingCode, setTrackingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<SacramentField>>({});
  const [submitting, setSubmitting] = useState(false);

  const certSacrament: CertificateSacrament =
    sacramentType === "ANOINTING" ? "BAPTISM" : sacramentType;

  function setFieldError(field: SacramentField, msg: string | null) {
    setFieldErrors((prev) => {
      if (!msg && !prev[field]) return prev;
      if (msg && prev[field] === msg) return prev;
      const next = { ...prev };
      if (msg) {
        next[field] = msg;
      } else {
        delete next[field];
      }
      return next;
    });
  }

  function clearFieldError(field: SacramentField) {
    setFieldError(field, null);
  }

  function handleRequestKindChange(val: "BOOKING" | "CERTIFICATE_COPY") {
    if (val === requestKind) return;
    setRequestKind(val);
    if (val === "CERTIFICATE_COPY") {
      if (sacramentType === "ANOINTING") {
        setSacramentType("BAPTISM");
      }
      setFile(null);
    }
    setFieldErrors({});
    setError(null);
    setTrackingCode(null);
  }

  function handleFileChange(nextFile: File | null) {
    setFile(nextFile);
    if (!nextFile) {
      clearFieldError("file");
      return;
    }
    const fileErr = validateAttachmentFile(nextFile, {
      required: false,
      maxBytes: MAX_ATTACHMENT_BYTES,
      messages: {
        empty: t.common.forms.validation.fileEmpty,
        tooLarge: interpolate(t.common.forms.validation.fileTooLarge, {
          maxMb: MAX_ATTACHMENT_MB,
        }),
        invalidType: t.common.forms.validation.fileInvalidType,
      },
    });
    setFieldError("file", fileErr);
  }

  function validateField(field: SacramentField): string | null {
    switch (field) {
      case "applicantName": {
        const trimmed = applicantName.trim();
        if (!trimmed) return t.common.forms.validation.required;
        if (trimmed.length < 2) {
          return interpolate(t.common.forms.validation.minChars, { min: 2 });
        }
        if (trimmed.length > 160) {
          return interpolate(t.common.forms.validation.maxChars, { max: 160 });
        }
        if (!isValidPersonName(trimmed)) {
          return t.common.forms.validation.invalidName;
        }
        return null;
      }
      case "applicantPhone": {
        if (!applicantPhone.trim()) return t.common.forms.validation.required;
        if (!isValidPhone(applicantPhone)) return t.common.forms.validation.invalidPhone;
        return null;
      }
      case "applicantEmail": {
        const trimmed = applicantEmail.trim();
        if (trimmed && !isValidEmail(trimmed)) {
          return t.common.forms.validation.invalidEmail;
        }
        return null;
      }
      case "candidateName": {
        const trimmed = candidateName.trim();
        if (!trimmed) return t.common.forms.validation.required;
        if (trimmed.length < 2) {
          return interpolate(t.common.forms.validation.minChars, { min: 2 });
        }
        if (trimmed.length > 160) {
          return interpolate(t.common.forms.validation.maxChars, { max: 160 });
        }
        if (!isValidPersonName(trimmed)) {
          return t.common.forms.validation.invalidName;
        }
        return null;
      }
      case "preferredDate": {
        if (requestKind !== "BOOKING" || !preferredDate.trim()) return null;
        if (!isValidIsoDate(preferredDate)) return t.common.forms.validation.invalidDate;
        if (!isDateNotInPast(preferredDate, todayPht)) {
          return t.common.forms.validation.dateInPast;
        }
        return null;
      }
      case "preferredTime": {
        if (requestKind !== "BOOKING" || !preferredDate.trim()) return null;
        if (!isValidTimeHhMm(preferredTime)) return t.common.forms.validation.invalidTime;
        return null;
      }
      case "purpose": {
        if (requestKind !== "CERTIFICATE_COPY") return null;
        const trimmed = purpose.trim();
        if (!trimmed) return t.common.forms.validation.required;
        if (trimmed.length < 3) {
          return interpolate(t.common.forms.validation.minChars, { min: 3 });
        }
        if (trimmed.length > 160) {
          return interpolate(t.common.forms.validation.maxChars, { max: 160 });
        }
        return null;
      }
      case "approxYear": {
        if (requestKind !== "CERTIFICATE_COPY" || !approxYear.trim()) return null;
        if (!isValidApproxYear(approxYear, currentYear)) {
          return interpolate(t.common.forms.validation.invalidYear, {
            maxYear: currentYear,
          });
        }
        return null;
      }
      case "file": {
        if (requestKind !== "BOOKING" || !file) return null;
        return validateAttachmentFile(file, {
          required: false,
          maxBytes: MAX_ATTACHMENT_BYTES,
          messages: {
            empty: t.common.forms.validation.fileEmpty,
            tooLarge: interpolate(t.common.forms.validation.fileTooLarge, {
              maxMb: MAX_ATTACHMENT_MB,
            }),
            invalidType: t.common.forms.validation.fileInvalidType,
          },
        });
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTrackingCode(null);

    const fieldsToCheck: SacramentField[] =
      requestKind === "BOOKING"
        ? [
            "applicantName",
            "applicantPhone",
            "applicantEmail",
            "candidateName",
            "preferredDate",
            "preferredTime",
            "file",
          ]
        : [
            "applicantName",
            "applicantPhone",
            "applicantEmail",
            "candidateName",
            "purpose",
            "approxYear",
          ];

    const nextErrors: FieldErrors<SacramentField> = {};
    for (const f of fieldsToCheck) {
      const msg = validateField(f);
      if (msg) nextErrors[f] = msg;
    }

    let preferredStartIso: string | null = null;
    let preferredEndIso: string | null = null;
    if (
      requestKind === "BOOKING" &&
      preferredDate.trim() &&
      !nextErrors.preferredDate &&
      !nextErrors.preferredTime
    ) {
      const startIso = phtDateTimeToIso(preferredDate, preferredTime);
      if (!startIso) {
        nextErrors.preferredDate = t.common.forms.validation.invalidDate;
      } else {
        preferredStartIso = startIso;
        preferredEndIso = new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString();
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError(t.common.forms.reviewErrors);
      focusFirstInvalidField(formRef.current);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const fd = new FormData();
      const effectiveSacrament =
        requestKind === "CERTIFICATE_COPY" ? certSacrament : sacramentType;

      fd.set("requestKind", requestKind);
      fd.set("sacramentType", effectiveSacrament);
      fd.set("applicantName", applicantName.trim());
      if (applicantEmail.trim()) fd.set("applicantEmail", applicantEmail.trim());
      fd.set("applicantPhone", applicantPhone.trim());
      fd.set(
        "subjectDetails",
        JSON.stringify({
          candidateName: candidateName.trim(),
          purpose: requestKind === "CERTIFICATE_COPY" ? purpose.trim() : undefined,
          approximateYear:
            requestKind === "CERTIFICATE_COPY" && approxYear.trim()
              ? Number(approxYear.trim())
              : undefined,
        })
      );

      if (preferredStartIso && preferredEndIso) {
        fd.set("preferredStartIso", preferredStartIso);
        fd.set("preferredEndIso", preferredEndIso);
      }

      if (requestKind === "BOOKING" && file) {
        fd.append("documents", file);
        fd.append("documentLabels", `${effectiveSacrament}_REQUIREMENT`);
      }

      const res = await fetch("/api/public/sacraments/requests", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as {
        trackingCode?: string;
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<SacramentField>(data, {
          fallback: t.sacraments.form.submitFailed,
          validationFallback: t.common.forms.reviewErrors,
          fieldMap: {
            applicantName: "applicantName",
            applicantPhone: "applicantPhone",
            applicantEmail: "applicantEmail",
            preferredStartIso: "preferredDate",
            preferredEndIso: "preferredTime",
            purpose: "purpose",
          },
          fieldMessages: {
            applicantName: t.common.forms.validation.invalidName,
            applicantPhone: t.common.forms.validation.invalidPhone,
            applicantEmail: t.common.forms.validation.invalidEmail,
            preferredDate: t.common.forms.validation.invalidDate,
            preferredTime: t.common.forms.validation.invalidTime,
            purpose: interpolate(t.common.forms.validation.minChars, { min: 3 }),
          },
        });
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formRef.current);
        }
        return;
      }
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
              <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-6 text-sm">
                <div>
                  <label className="mb-2.5 block text-xs font-semibold text-ink-secondary">
                    {t.sacraments.form.requestTypeLabel}
                  </label>
                  <div className="inline-flex w-full flex-wrap gap-1.5 rounded-2xl border border-chiseled bg-travertine p-1.5 sm:w-auto">
                    <AnimatedBackground
                      value={requestKind}
                      onValueChange={(val) => {
                        if (val === "BOOKING" || val === "CERTIFICATE_COPY") {
                          handleRequestKindChange(val);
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
                    {requestKind === "BOOKING"
                      ? t.sacraments.form.sacramentScheduleLabel
                      : t.sacraments.form.certificateTypeLabel}
                  </label>
                  {requestKind === "BOOKING" ? (
                    <div className="flex flex-wrap gap-2">
                      <AnimatedBackground
                        value={sacramentType}
                        onValueChange={(val) => {
                          if (BOOKING_SACRAMENTS.includes(val as BookingSacrament)) {
                            setSacramentType(val as BookingSacrament);
                          }
                        }}
                        className="rounded-full bg-umber"
                        transition={{ type: "spring", bounce: 0.1, duration: 0.14 }}
                      >
                        {BOOKING_SACRAMENTS.map((s) => (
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
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <AnimatedBackground
                        value={certSacrament}
                        onValueChange={(val) => {
                          if (CERTIFICATE_SACRAMENTS.includes(val as CertificateSacrament)) {
                            setSacramentType(val as CertificateSacrament);
                          }
                        }}
                        className="rounded-full bg-umber"
                        transition={{ type: "spring", bounce: 0.1, duration: 0.14 }}
                      >
                        {CERTIFICATE_SACRAMENTS.map((s) => (
                          <button
                            key={s}
                            type="button"
                            data-id={s}
                            className={cn(
                              "whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
                              certSacrament === s
                                ? "border-transparent text-walnut-ink"
                                : "border-chiseled bg-limestone text-muted-stone hover:border-brass hover:text-ink"
                            )}
                          >
                            {t.sacraments.form.certificateNames[s]}
                          </button>
                        ))}
                      </AnimatedBackground>
                    </div>
                  )}
                </div>

                {requestKind === "BOOKING" ? (
                  <div className="rounded-2xl border border-brass/30 bg-brass-wash p-4 text-xs leading-relaxed text-brass-deep">
                    <strong className="font-semibold">
                      {interpolate(t.sacraments.form.checklistPrefix, {
                        sacrament: sacramentLabels[sacramentType],
                      })}
                    </strong>{" "}
                    {requirementsHint[sacramentType]}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-olive/25 bg-olive-wash p-4 text-xs leading-relaxed text-olive">
                    <strong className="font-semibold">
                      {interpolate(t.sacraments.form.certificateChecklistPrefix, {
                        certificate: t.sacraments.form.certificateNames[certSacrament],
                      })}
                    </strong>{" "}
                    {t.sacraments.form.certificateRequirementsHint[certSacrament]}
                  </div>
                )}

                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    id="sac-applicant-name"
                    label={t.sacraments.form.applicantNameLabel}
                    required
                    error={fieldErrors.applicantName}
                  >
                    <Input
                      id="sac-applicant-name"
                      type="text"
                      autoComplete="name"
                      required
                      placeholder={t.sacraments.form.applicantNamePlaceholder}
                      value={applicantName}
                      onChange={(e) => {
                        setApplicantName(e.target.value);
                        clearFieldError("applicantName");
                      }}
                      onBlur={() => setFieldError("applicantName", validateField("applicantName"))}
                      invalid={Boolean(fieldErrors.applicantName)}
                      aria-describedby={getFieldDescribedBy(
                        "sac-applicant-name",
                        fieldErrors.applicantName
                      )}
                    />
                  </FormField>

                  <FormField
                    id="sac-phone"
                    label={t.sacraments.form.phoneLabel}
                    required
                    error={fieldErrors.applicantPhone}
                  >
                    <Input
                      id="sac-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={11}
                      required
                      placeholder={t.sacraments.form.phonePlaceholder}
                      value={applicantPhone}
                      onChange={(e) => {
                        setApplicantPhone(sanitizePhMobileInput(e.target.value));
                        clearFieldError("applicantPhone");
                      }}
                      onBlur={() => setFieldError("applicantPhone", validateField("applicantPhone"))}
                      invalid={Boolean(fieldErrors.applicantPhone)}
                      aria-describedby={getFieldDescribedBy(
                        "sac-phone",
                        fieldErrors.applicantPhone
                      )}
                    />
                  </FormField>

                  <FormField
                    id="sac-email"
                    label={t.sacraments.form.emailLabel}
                    error={fieldErrors.applicantEmail}
                  >
                    <Input
                      id="sac-email"
                      type="email"
                      autoComplete="email"
                      placeholder={t.sacraments.form.emailPlaceholder}
                      value={applicantEmail}
                      onChange={(e) => {
                        setApplicantEmail(e.target.value);
                        clearFieldError("applicantEmail");
                      }}
                      onBlur={() => setFieldError("applicantEmail", validateField("applicantEmail"))}
                      invalid={Boolean(fieldErrors.applicantEmail)}
                      aria-describedby={getFieldDescribedBy(
                        "sac-email",
                        fieldErrors.applicantEmail
                      )}
                    />
                  </FormField>

                  <FormField
                    id="sac-candidate"
                    label={
                      requestKind === "BOOKING"
                        ? t.sacraments.form.candidateLabel
                        : t.sacraments.form.certificateCandidateLabel
                    }
                    required
                    error={fieldErrors.candidateName}
                  >
                    <Input
                      id="sac-candidate"
                      type="text"
                      required
                      placeholder={
                        requestKind === "BOOKING"
                          ? t.sacraments.form.candidatePlaceholder
                          : t.sacraments.form.certificateCandidatePlaceholder
                      }
                      value={candidateName}
                      onChange={(e) => {
                        setCandidateName(e.target.value);
                        clearFieldError("candidateName");
                      }}
                      onBlur={() => setFieldError("candidateName", validateField("candidateName"))}
                      invalid={Boolean(fieldErrors.candidateName)}
                      aria-describedby={getFieldDescribedBy(
                        "sac-candidate",
                        fieldErrors.candidateName
                      )}
                    />
                  </FormField>
                </div>

                <TransitionPanel activeIndex={requestKind === "BOOKING" ? 0 : 1}>
                  <div className="space-y-6">
                    <FormSection
                      title={t.sacraments.form.preferredDateTimeLabel}
                      description={t.sacraments.form.preferredDateHint}
                    >
                      <div className="grid gap-4 sm:grid-cols-2">
                        <FormField
                          id="sac-preferred-date"
                          label={t.sacraments.form.preferredDateLabel}
                          optionalLabel={t.common.forms.optional}
                          error={fieldErrors.preferredDate}
                        >
                          <Input
                            id="sac-preferred-date"
                            type="date"
                            min={todayPht}
                            aria-label={t.sacraments.form.preferredDateAria}
                            value={preferredDate}
                            onChange={(e) => {
                              setPreferredDate(e.target.value);
                              clearFieldError("preferredDate");
                            }}
                            onBlur={() =>
                              setFieldError("preferredDate", validateField("preferredDate"))
                            }
                            invalid={Boolean(fieldErrors.preferredDate)}
                            aria-describedby={getFieldDescribedBy(
                              "sac-preferred-date",
                              fieldErrors.preferredDate
                            )}
                          />
                        </FormField>

                        <FormField
                          id="sac-preferred-time"
                          label={t.sacraments.form.preferredTimeLabel}
                          optionalLabel={t.common.forms.optional}
                          error={fieldErrors.preferredTime}
                        >
                          <Input
                            id="sac-preferred-time"
                            type="time"
                            aria-label={t.sacraments.form.preferredTimeAria}
                            value={preferredTime}
                            onChange={(e) => {
                              setPreferredTime(e.target.value);
                              clearFieldError("preferredTime");
                            }}
                            onBlur={() =>
                              setFieldError("preferredTime", validateField("preferredTime"))
                            }
                            invalid={Boolean(fieldErrors.preferredTime)}
                            aria-describedby={getFieldDescribedBy(
                              "sac-preferred-time",
                              fieldErrors.preferredTime
                            )}
                          />
                        </FormField>
                      </div>
                    </FormSection>

                    <FormSection>
                      <FormField
                        id="sac-doc"
                        label={interpolate(t.sacraments.form.uploadLabel, {
                          maxMb: MAX_ATTACHMENT_MB,
                        })}
                        optionalLabel={t.common.forms.optional}
                        hint={t.sacraments.form.uploadHint}
                        error={fieldErrors.file}
                      >
                        <FileDropzone
                          id="sac-doc"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          file={file}
                          onFileChange={handleFileChange}
                          maxMb={MAX_ATTACHMENT_MB}
                          invalid={Boolean(fieldErrors.file)}
                          describedBy={getFieldDescribedBy(
                            "sac-doc",
                            fieldErrors.file,
                            t.sacraments.form.uploadHint
                          )}
                          labels={{
                            chooseFile: t.common.forms.dropzone.chooseFile,
                            dragHint: t.common.forms.dropzone.dragHint,
                            acceptedFormats: interpolate(t.common.forms.dropzone.acceptedFormats, {
                              maxMb: MAX_ATTACHMENT_MB,
                            }),
                            replaceFile: t.common.forms.dropzone.replaceFile,
                            removeFile: t.common.forms.dropzone.removeFile,
                          }}
                        />
                      </FormField>
                    </FormSection>
                  </div>

                  <FormSection>
                    <div className="grid gap-5 sm:grid-cols-12">
                      <FormField
                        id="sac-purpose"
                        label={t.sacraments.form.certificatePurposeLabel}
                        required
                        error={fieldErrors.purpose}
                        className="sm:col-span-7"
                      >
                        <Input
                          id="sac-purpose"
                          type="text"
                          required
                          maxLength={160}
                          placeholder={t.sacraments.form.certificatePurposePlaceholder}
                          value={purpose}
                          onChange={(e) => {
                            setPurpose(e.target.value);
                            clearFieldError("purpose");
                          }}
                          onBlur={() => setFieldError("purpose", validateField("purpose"))}
                          invalid={Boolean(fieldErrors.purpose)}
                          aria-describedby={getFieldDescribedBy(
                            "sac-purpose",
                            fieldErrors.purpose
                          )}
                        />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {t.sacraments.form.certificatePurposePresets.map((preset) => {
                            const selected = purpose === preset;
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  setPurpose(preset);
                                  clearFieldError("purpose");
                                }}
                                className={cn(
                                  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                                  selected
                                    ? "border-umber bg-umber text-walnut-ink"
                                    : "border-chiseled bg-paper text-ink-secondary hover:border-brass hover:bg-travertine"
                                )}
                              >
                                {preset}
                              </button>
                            );
                          })}
                        </div>
                      </FormField>

                      <FormField
                        id="sac-approx-year"
                        label={t.sacraments.form.approxYearLabel}
                        optionalLabel={t.common.forms.optional}
                        hint={t.sacraments.form.approxYearHint}
                        error={fieldErrors.approxYear}
                        className="sm:col-span-5"
                      >
                        <Input
                          id="sac-approx-year"
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          placeholder={t.sacraments.form.approxYearPlaceholder}
                          value={approxYear}
                          onChange={(e) => {
                            setApproxYear(e.target.value.replace(/\D/g, "").slice(0, 4));
                            clearFieldError("approxYear");
                          }}
                          onBlur={() => setFieldError("approxYear", validateField("approxYear"))}
                          invalid={Boolean(fieldErrors.approxYear)}
                          aria-describedby={getFieldDescribedBy(
                            "sac-approx-year",
                            fieldErrors.approxYear,
                            t.sacraments.form.approxYearHint
                          )}
                          className="tabular-nums"
                        />
                      </FormField>
                    </div>
                  </FormSection>
                </TransitionPanel>

                {error && <FormAlert tone="error">{error}</FormAlert>}

                {trackingCode && (
                  <FormAlert tone="success" title={t.sacraments.form.submittedTitle}>
                    <p>
                      {t.sacraments.form.trackingCodeLabel}{" "}
                      <span className="font-mono font-semibold">{trackingCode}</span>
                    </p>
                    <Link
                      href={localizePath(`/track?code=${encodeURIComponent(trackingCode)}`, locale)}
                      className="mt-2 inline-block text-xs font-semibold underline"
                    >
                      {t.sacraments.form.trackRequestLink}
                    </Link>
                  </FormAlert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-parchment pt-5">
                  <span className="inline-flex flex-wrap items-center gap-2 text-xs text-muted-stone">
                    {requestKind === "BOOKING" ? (
                      <>
                        <Lock className="h-3.5 w-3.5 shrink-0 text-olive" aria-hidden="true" />
                        <span>{t.sacraments.form.encryptionNote}</span>
                        <Link
                          href={localizePath("/privacy", locale)}
                          className="inline-flex items-center py-1 font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink"
                        >
                          {t.sacraments.form.privacyNoticeLink}
                        </Link>
                      </>
                    ) : (
                      <>
                        <ShieldCheck
                          className="h-3.5 w-3.5 shrink-0 text-olive"
                          aria-hidden="true"
                        />
                        <span>{t.sacraments.form.certificatePickupNote}</span>
                        <Link
                          href={localizePath("/privacy", locale)}
                          className="inline-flex items-center py-1 font-semibold text-umber underline decoration-brass underline-offset-4 hover:text-ink"
                        >
                          {t.sacraments.form.privacyNoticeLink}
                        </Link>
                      </>
                    )}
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
                          ? requestKind === "BOOKING" && file
                            ? t.sacraments.form.uploading
                            : t.sacraments.form.sending
                          : requestKind === "BOOKING"
                            ? t.sacraments.form.submit
                            : t.sacraments.form.submitCertificate}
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
              {requestKind === "BOOKING" ? (
                <>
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
                    key="BOOKING"
                    defaultValue={sacramentType}
                    className="mt-5 divide-y divide-chiseled border-t border-chiseled"
                  >
                    {BOOKING_SACRAMENTS.map((item) => (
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
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-xs font-semibold text-olive">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{t.sacraments.form.certificateSidebar.badge}</span>
                  </div>
                  <h2 className="mt-2 font-serif text-2xl font-normal text-ink">
                    {t.sacraments.form.certificateSidebar.title}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-muted-stone">
                    {t.sacraments.form.certificateSidebar.body}
                  </p>

                  <Accordion
                    key="CERTIFICATE_COPY"
                    defaultValue={certSacrament}
                    className="mt-5 divide-y divide-chiseled border-t border-chiseled"
                  >
                    {CERTIFICATE_SACRAMENTS.map((item) => (
                      <AccordionItem key={item} value={item}>
                        <AccordionTrigger className="py-3.5 text-left transition-colors hover:text-umber">
                          <span className="pr-4 font-serif text-base font-medium text-ink">
                            {t.sacraments.form.certificateNames[item]}
                          </span>
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-chiseled bg-paper text-umber transition-transform duration-300 group-data-[expanded]:rotate-45 group-data-[expanded]:border-umber group-data-[expanded]:bg-umber group-data-[expanded]:text-walnut-ink">
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </AccordionTrigger>
                        <AccordionContent>
                          <p className="pb-4 pr-4 text-xs leading-relaxed text-muted-stone">
                            {t.sacraments.form.certificateRequirementsHint[item]}
                          </p>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </>
              )}
            </aside>
          </InView>
        </div>
      </div>
    </div>
  );
}
