"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { AdminWorkspaceBar, useWorkspaceSection } from "@/components/admin/workspace-bar";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  CheckboxCard,
  FileDropzone,
  FormAlert,
  FormField,
  FormModal,
  Input,
  Select,
  Textarea,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isValidEmail,
  isValidIsoDate,
  omitFieldError,
  parseApiFormError,
  parsePositiveCentavos,
  validateAttachmentFile,
} from "@/lib/form-validation";
import { toPhtDateString } from "@/lib/time";

const MAX_ATTACHMENT_MB = Number(process.env.NEXT_PUBLIC_MAX_ATTACHMENT_MB) || 10;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;

type WalkInField = "fundId" | "donorName" | "donorEmail" | "amountCentavos" | "notes" | "proof";
type CreateFundField = "code" | "name" | "description" | "goalCentavos";
type EditFundField = "name" | "description" | "goalCentavos";
type ReasonField = "reason";
type PledgeField =
  | "fundId"
  | "donorName"
  | "donorEmail"
  | "amountCentavos"
  | "frequency"
  | "startDate";
type EditPledgeField = PledgeField | "status" | "endDate";

const ATTACHMENT_MESSAGES = {
  empty: "Selected attachment file is empty.",
  tooLarge: `Attachment exceeds the ${MAX_ATTACHMENT_MB} MB limit.`,
  invalidType: "Unsupported file type. Please upload a JPG, PNG, WebP, or PDF file.",
};

type PledgeFrequency = "WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUAL";
type PledgeStatus = "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED";

interface Fund {
  id: string;
  code: string;
  name: string;
  description: string | null;
  goalCentavos: number | null;
  isPublicGivingEnabled: boolean;
  isActive: boolean;
}

interface DonationRow {
  id: string;
  trackingCode: string;
  fundId: string;
  fundCode: string | null;
  fundName: string | null;
  donorName: string;
  amountCentavos: number;
  channel: string;
  status: string;
  externalPaymentRef: string | null;
  proofAttachmentId: string | null;
  proofFilename: string | null;
  receiptId: string | null;
  orNumber: string | null;
  receiptStatus: string | null;
  notes: string | null;
  createdAt: string;
}

interface PledgeRow {
  id: string;
  trackingCode: string;
  donorName: string;
  donorEmail: string | null;
  donorPhone: string | null;
  fundId: string;
  fundCode: string | null;
  fundName: string | null;
  amountCentavos: number;
  frequency: PledgeFrequency;
  status: PledgeStatus;
  startDate: string;
  endDate: string | null;
}

type ConfirmState =
  | { kind: "DISABLE_FUND"; fund: Fund }
  | { kind: "ENABLE_FUND"; fund: Fund }
  | { kind: "DELETE_FUND"; fund: Fund }
  | { kind: "VERIFY_DONATION"; donation: DonationRow }
  | { kind: "PAUSE_PLEDGE"; pledge: PledgeRow }
  | { kind: "RESUME_PLEDGE"; pledge: PledgeRow }
  | { kind: "DELETE_PLEDGE"; pledge: PledgeRow };

interface GivingCacheData {
  funds: Fund[];
  donations: DonationRow[];
  pledges: PledgeRow[];
}

const GIVING_CACHE_KEY = "admin:giving";
const GIVING_SECTIONS = ["walkin", "donations", "pledges"] as const;

export default function AdminGivingPage() {
  const toast = useToast();
  const sessionUser = useAdminSession();
  const canReadFunds = sessionUser ? hasCapability(sessionUser.role, "funds:read") : false;
  const canReadGiving = sessionUser ? hasCapability(sessionUser.role, "giving:read") : false;
  const canRead = canReadFunds || canReadGiving;
  const canWalkIn = sessionUser ? hasCapability(sessionUser.role, "giving:walkin") : false;
  const canVerify = sessionUser ? hasCapability(sessionUser.role, "giving:verify_bank") : false;
  const canManageFunds = sessionUser ? hasCapability(sessionUser.role, "funds:manage") : false;
  const canVoid = sessionUser ? hasCapability(sessionUser.role, "receipts:void") : false;

  const initialCached = canRead ? getCached<GivingCacheData>(GIVING_CACHE_KEY) : undefined;

  const [funds, setFunds] = useState<Fund[]>(() => initialCached?.funds ?? []);
  const [donations, setDonations] = useState<DonationRow[]>(
    () => initialCached?.donations ?? []
  );
  const [pledges, setPledges] = useState<PledgeRow[]>(() => initialCached?.pledges ?? []);
  const [loading, setLoading] = useState(canRead && !initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, selectSection] = useWorkspaceSection(GIVING_SECTIONS);

  // Walk-in Cash Donation form state
  const [fundId, setFundId] = useState(
    () => initialCached?.funds.find((f) => f.isActive)?.id ?? ""
  );
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [amountPesos, setAmountPesos] = useState("");
  const [notes, setNotes] = useState("");
  const [walkInProof, setWalkInProof] = useState<File | null>(null);
  const [walkInSubmitting, setWalkInSubmitting] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [orNumber, setOrNumber] = useState<string | null>(null);
  const [walkInError, setWalkInError] = useState<string | null>(null);
  const [walkInFieldErrors, setWalkInFieldErrors] = useState<FieldErrors<WalkInField>>({});

  // Parish Fund create form state
  const [newFundCode, setNewFundCode] = useState("");
  const [newFundName, setNewFundName] = useState("");
  const [newFundDesc, setNewFundDesc] = useState("");
  const [newFundGoalPhp, setNewFundGoalPhp] = useState("");
  const [fundSubmitting, setFundSubmitting] = useState(false);
  const [fundError, setFundError] = useState<string | null>(null);
  const [fundFieldErrors, setFundFieldErrors] = useState<FieldErrors<CreateFundField>>({});
  const [fundSuccess, setFundSuccess] = useState<string | null>(null);

  // Edit Fund modal state
  const [editingFund, setEditingFund] = useState<Fund | null>(null);
  const [editFundName, setEditFundName] = useState("");
  const [editFundDesc, setEditFundDesc] = useState("");
  const [editFundGoalPhp, setEditFundGoalPhp] = useState("");
  const [editFundPublic, setEditFundPublic] = useState(true);
  const [editFundActive, setEditFundActive] = useState(true);
  const [editFundSubmitting, setEditFundSubmitting] = useState(false);
  const [editFundError, setEditFundError] = useState<string | null>(null);
  const [editFundFieldErrors, setEditFundFieldErrors] = useState<FieldErrors<EditFundField>>({});

  // Reject Bank Transfer modal state
  const [rejectingDonation, setRejectingDonation] = useState<DonationRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [rejectFieldErrors, setRejectFieldErrors] = useState<FieldErrors<ReasonField>>({});

  // Void OR modal state
  const [voidingDonation, setVoidingDonation] = useState<DonationRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voidFieldErrors, setVoidFieldErrors] = useState<FieldErrors<ReasonField>>({});

  // Pledge create form state
  const [pledgeFundId, setPledgeFundId] = useState(
    () => initialCached?.funds.find((f) => f.isActive)?.id ?? ""
  );
  const [pledgeDonorName, setPledgeDonorName] = useState("");
  const [pledgeDonorEmail, setPledgeDonorEmail] = useState("");
  const [pledgeAmountPesos, setPledgeAmountPesos] = useState("");
  const [pledgeFrequency, setPledgeFrequency] = useState<PledgeFrequency>("MONTHLY");
  const [pledgeStartDate, setPledgeStartDate] = useState(() => toPhtDateString());
  const [pledgeSubmitting, setPledgeSubmitting] = useState(false);
  const [pledgeLoadError, setPledgeLoadError] = useState<string | null>(null);
  const [pledgeFormError, setPledgeFormError] = useState<string | null>(null);
  const [pledgeFieldErrors, setPledgeFieldErrors] = useState<FieldErrors<PledgeField>>({});
  const [pledgeSuccess, setPledgeSuccess] = useState<string | null>(null);

  // Edit Pledge modal state
  const [editingPledge, setEditingPledge] = useState<PledgeRow | null>(null);
  const [editPledgeDonorName, setEditPledgeDonorName] = useState("");
  const [editPledgeFundId, setEditPledgeFundId] = useState("");
  const [editPledgeAmountPesos, setEditPledgeAmountPesos] = useState("");
  const [editPledgeFrequency, setEditPledgeFrequency] = useState<PledgeFrequency>("MONTHLY");
  const [editPledgeStatus, setEditPledgeStatus] = useState<PledgeStatus>("ACTIVE");
  const [editPledgeStartDate, setEditPledgeStartDate] = useState("");
  const [editPledgeEndDate, setEditPledgeEndDate] = useState("");
  const [editPledgeSubmitting, setEditPledgeSubmitting] = useState(false);
  const [editPledgeError, setEditPledgeError] = useState<string | null>(null);
  const [editPledgeFieldErrors, setEditPledgeFieldErrors] = useState<FieldErrors<EditPledgeField>>({});

  // Shared ConfirmDialog state
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);

  const activeFunds = useMemo(() => funds.filter((f) => f.isActive), [funds]);

  const loadData = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setLoadError(null);
    if (getCached<GivingCacheData>(GIVING_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [fRes, dRes, pRes] = await Promise.all([
        canReadFunds ? fetch("/api/admin/funds") : Promise.resolve(null),
        canReadGiving ? fetch("/api/admin/donations") : Promise.resolve(null),
        canReadGiving ? fetch("/api/admin/pledges") : Promise.resolve(null),
      ]);

      if ([fRes, dRes, pRes].some((r) => r?.status === 401)) {
        redirectToAdminLogin();
        return;
      }

      if ((fRes && !fRes.ok) || (dRes && !dRes.ok)) {
        const failed = fRes && !fRes.ok ? fRes : dRes;
        const errJson = (await failed?.json().catch(() => ({}))) as { error?: string };
        setLoadError(errJson?.error ?? "Unable to load giving records.");
        return;
      }

      const fJson = fRes ? ((await fRes.json()) as { funds: Fund[] }) : { funds: [] };
      const nextFunds = fJson.funds ?? [];
      setFunds(nextFunds);

      const nextActive = nextFunds.filter((f) => f.isActive);
      setFundId((prev) =>
        prev && nextActive.some((f) => f.id === prev) ? prev : (nextActive[0]?.id ?? "")
      );
      setPledgeFundId((prev) =>
        prev && nextActive.some((f) => f.id === prev) ? prev : (nextActive[0]?.id ?? "")
      );

      const dJson = dRes
        ? ((await dRes.json()) as { donations: DonationRow[] })
        : { donations: [] };
      const nextDonations = dJson.donations ?? [];
      setDonations(nextDonations);

      let nextPledges = getCached<GivingCacheData>(GIVING_CACHE_KEY)?.pledges ?? [];
      if (pRes) {
        if (pRes.ok) {
          const pJson = (await pRes.json()) as { pledges: PledgeRow[] };
          nextPledges = pJson.pledges ?? [];
          setPledges(nextPledges);
          setPledgeLoadError(null);
        } else {
          const pErr = (await pRes.json().catch(() => ({}))) as { error?: string };
          setPledgeLoadError(pErr.error ?? "Unable to load recurring pledges.");
        }
      }

      setCached(GIVING_CACHE_KEY, {
        funds: nextFunds,
        donations: nextDonations,
        pledges: nextPledges,
      });
    } catch {
      setLoadError("Network error while loading giving & funds data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canRead, canReadFunds, canReadGiving]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleProofChange(file: File | null) {
    setWalkInProof(file);
    const err = validateAttachmentFile(file, {
      required: false,
      maxBytes: MAX_ATTACHMENT_BYTES,
      messages: ATTACHMENT_MESSAGES,
    });
    setWalkInFieldErrors((prev) => {
      if (err) return { ...prev, proof: err };
      return omitFieldError(prev, "proof");
    });
  }

  async function recordWalkIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (walkInSubmitting) return;
    const formEl = e.currentTarget;
    setWalkInError(null);
    setReceiptUrl(null);
    setOrNumber(null);

    const trimmedDonor = donorName.trim();
    const trimmedEmail = donorEmail.trim();
    const trimmedNotes = notes.trim();
    const nextErrors: FieldErrors<WalkInField> = {};

    if (!fundId) {
      nextErrors.fundId = "Please select an active fund.";
    }
    if (!trimmedDonor) {
      nextErrors.donorName = "Donor full name is required.";
    } else if (trimmedDonor.length > 160) {
      nextErrors.donorName = "Donor name must be 160 characters or fewer.";
    }
    if (trimmedEmail) {
      if (trimmedEmail.length > 255) {
        nextErrors.donorEmail = "Email must be 255 characters or fewer.";
      } else if (!isValidEmail(trimmedEmail)) {
        nextErrors.donorEmail = "Please enter a valid email address.";
      }
    }
    const centavos = parsePositiveCentavos(amountPesos, 1);
    if (centavos === null) {
      nextErrors.amountCentavos = "Please enter a valid donation amount greater than PHP 0.00.";
    }
    if (trimmedNotes.length > 500) {
      nextErrors.notes = "Notes must be 500 characters or fewer.";
    }
    const proofErr = validateAttachmentFile(walkInProof, {
      required: false,
      maxBytes: MAX_ATTACHMENT_BYTES,
      messages: ATTACHMENT_MESSAGES,
    });
    if (proofErr) {
      nextErrors.proof = proofErr;
    }

    if (Object.keys(nextErrors).length > 0 || centavos === null) {
      setWalkInFieldErrors(nextErrors);
      setWalkInError("Please review the highlighted fields below.");
      focusFirstInvalidField(formEl);
      return;
    }

    setWalkInFieldErrors({});
    setWalkInSubmitting(true);
    try {
      let res: Response;
      if (walkInProof) {
        const fd = new FormData();
        fd.append("fundId", fundId);
        fd.append("donorName", trimmedDonor);
        if (trimmedEmail) fd.append("donorEmail", trimmedEmail);
        fd.append("amountCentavos", String(centavos));
        if (trimmedNotes) fd.append("notes", trimmedNotes);
        fd.append("proof", walkInProof);
        res = await fetch("/api/admin/donations/walk-in", {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch("/api/admin/donations/walk-in", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fundId,
            donorName: trimmedDonor,
            donorEmail: trimmedEmail || null,
            amountCentavos: centavos,
            notes: trimmedNotes || null,
          }),
        });
      }

      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        officialReceipt?: { orNumber: string };
        receiptPdfUrl?: string;
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<WalkInField>(data, {
          fallback: "Failed to record walk-in donation.",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            fundId: "fundId",
            donorName: "donorName",
            donorEmail: "donorEmail",
            amountCentavos: "amountCentavos",
            notes: "notes",
          },
        });
        setWalkInFieldErrors(parsed.fieldErrors);
        setWalkInError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }

      setOrNumber(data.officialReceipt?.orNumber ?? null);
      setReceiptUrl(data.receiptPdfUrl ?? null);
      toast.success(
        `Walk-in donation recorded${data.officialReceipt?.orNumber ? ` (${data.officialReceipt.orNumber})` : ""}.`
      );
      setWalkInFieldErrors({});
      setDonorName("");
      setDonorEmail("");
      setAmountPesos("");
      setNotes("");
      setWalkInProof(null);
      invalidateCache("admin:finance:");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while recording walk-in donation.";
      setWalkInError(msg);
      toast.error(msg);
    } finally {
      setWalkInSubmitting(false);
    }
  }

  async function createFund(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (fundSubmitting) return;
    const formEl = e.currentTarget;
    setFundError(null);
    setFundSuccess(null);

    const trimmedCode = newFundCode.trim();
    const trimmedName = newFundName.trim();
    const trimmedDesc = newFundDesc.trim();
    const trimmedGoal = newFundGoalPhp.trim();
    const nextErrors: FieldErrors<CreateFundField> = {};

    if (trimmedCode.length < 2 || trimmedCode.length > 32) {
      nextErrors.code = "Fund code must be 2 to 32 characters.";
    }
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      nextErrors.name = "Fund name must be 2 to 120 characters.";
    }
    if (trimmedDesc.length > 500) {
      nextErrors.description = "Description must be 500 characters or fewer.";
    }

    let goalCentavos: number | null = null;
    if (trimmedGoal) {
      const parsed = parsePositiveCentavos(trimmedGoal, 100);
      if (parsed === null) {
        nextErrors.goalCentavos =
          "Target goal must be at least PHP 1.00, or leave blank for an ongoing fund.";
      } else {
        goalCentavos = parsed;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFundFieldErrors(nextErrors);
      setFundError(
        nextErrors.goalCentavos ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setFundFieldErrors({});
    setFundSubmitting(true);

    try {
      const res = await fetch("/api/admin/funds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: trimmedCode,
          name: trimmedName,
          description: trimmedDesc || null,
          goalCentavos,
        }),
      });

      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<CreateFundField>(data, {
          fallback: "Failed to create parish fund.",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            code: "code",
            name: "name",
            description: "description",
            goalCentavos: "goalCentavos",
          },
        });
        setFundFieldErrors(parsed.fieldErrors);
        setFundError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }

      setFundFieldErrors({});
      setNewFundCode("");
      setNewFundName("");
      setNewFundDesc("");
      setNewFundGoalPhp("");
      setFundSuccess("Parish fund created.");
      toast.success("Parish fund created.");
      invalidateCache("admin:finance:");
      invalidateCache("admin:offertory");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while creating parish fund.";
      setFundError(msg);
      toast.error(msg);
    } finally {
      setFundSubmitting(false);
    }
  }

  function openEditFund(fund: Fund) {
    setEditingFund(fund);
    setEditFundName(fund.name);
    setEditFundDesc(fund.description ?? "");
    setEditFundGoalPhp(fund.goalCentavos ? (fund.goalCentavos / 100).toFixed(2) : "");
    setEditFundPublic(fund.isPublicGivingEnabled);
    setEditFundActive(fund.isActive);
    setEditFundError(null);
    setEditFundFieldErrors({});
  }

  async function submitEditFund(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingFund || editFundSubmitting) return;
    const formEl = e.currentTarget;
    setEditFundError(null);

    const trimmedName = editFundName.trim();
    const trimmedDesc = editFundDesc.trim();
    const trimmedGoal = editFundGoalPhp.trim();
    const nextErrors: FieldErrors<EditFundField> = {};

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      nextErrors.name = "Fund name must be 2 to 120 characters.";
    }
    if (trimmedDesc.length > 500) {
      nextErrors.description = "Description must be 500 characters or fewer.";
    }

    let goalCentavos: number | null = null;
    if (trimmedGoal) {
      const parsed = parsePositiveCentavos(trimmedGoal, 100);
      if (parsed === null) {
        nextErrors.goalCentavos =
          "Target goal must be at least PHP 1.00, or leave blank for an ongoing fund.";
      } else {
        goalCentavos = parsed;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setEditFundFieldErrors(nextErrors);
      setEditFundError(
        nextErrors.goalCentavos ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFundFieldErrors({});
    setEditFundSubmitting(true);

    try {
      const res = await fetch(`/api/admin/funds/${editingFund.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          description: trimmedDesc || null,
          goalCentavos,
          isPublicGivingEnabled: editFundPublic,
          isActive: editFundActive,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<EditFundField>(data, {
          fallback: "Failed to update fund.",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            name: "name",
            description: "description",
            goalCentavos: "goalCentavos",
          },
        });
        setEditFundFieldErrors(parsed.fieldErrors);
        setEditFundError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setEditFundFieldErrors({});
      setEditingFund(null);
      setFundSuccess("Parish fund updated.");
      toast.success("Parish fund updated.");
      invalidateCache("admin:finance:");
      invalidateCache("admin:offertory");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while updating fund.";
      setEditFundError(msg);
      toast.error(msg);
    } finally {
      setEditFundSubmitting(false);
    }
  }

  async function submitRejectDonation(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!rejectingDonation || rejectSubmitting) return;
    const formEl = e.currentTarget;
    setRejectError(null);
    const trimmedReason = rejectReason.trim();
    if (trimmedReason.length < 3 || trimmedReason.length > 500) {
      const msg =
        trimmedReason.length < 3
          ? "Rejection reason must be at least 3 characters."
          : "Rejection reason must be 500 characters or fewer.";
      setRejectFieldErrors({ reason: msg });
      setRejectError(msg);
      focusFirstInvalidField(formEl);
      return;
    }
    setRejectFieldErrors({});
    setRejectSubmitting(true);
    try {
      const res = await fetch(`/api/admin/donations/${rejectingDonation.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "REJECTED", reason: trimmedReason }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<ReasonField>(data, {
          fallback: "Failed to reject bank transfer.",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: { reason: "reason" },
        });
        setRejectFieldErrors(parsed.fieldErrors);
        setRejectError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      const code = rejectingDonation.trackingCode;
      setRejectFieldErrors({});
      setRejectingDonation(null);
      setRejectReason("");
      const msg = `Rejected bank transfer ${code}.`;
      setQueueMessage(msg);
      toast.success(msg);
      invalidateCache("admin:finance:");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while rejecting bank transfer.";
      setRejectError(msg);
      toast.error(msg);
    } finally {
      setRejectSubmitting(false);
    }
  }

  async function submitVoidReceipt(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!voidingDonation?.receiptId || voidSubmitting) return;
    const formEl = e.currentTarget;
    setVoidError(null);
    const trimmedReason = voidReason.trim();
    if (trimmedReason.length < 5 || trimmedReason.length > 500) {
      const msg =
        trimmedReason.length < 5
          ? "Void reason must be at least 5 characters."
          : "Void reason must be 500 characters or fewer.";
      setVoidFieldErrors({ reason: msg });
      setVoidError(msg);
      focusFirstInvalidField(formEl);
      return;
    }
    setVoidFieldErrors({});
    setVoidSubmitting(true);
    try {
      const res = await fetch(`/api/admin/receipts/${voidingDonation.receiptId}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: trimmedReason }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<ReasonField>(data, {
          fallback: "Failed to void Official Receipt.",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: { reason: "reason" },
        });
        setVoidFieldErrors(parsed.fieldErrors);
        setVoidError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      const orNum = voidingDonation.orNumber ?? voidingDonation.trackingCode;
      setVoidFieldErrors({});
      setVoidingDonation(null);
      setVoidReason("");
      const msg = `Voided Official Receipt ${orNum}.`;
      setQueueMessage(msg);
      toast.success(msg);
      invalidateCache("admin:finance:");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while voiding Official Receipt.";
      setVoidError(msg);
      toast.error(msg);
    } finally {
      setVoidSubmitting(false);
    }
  }

  async function createPledge(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pledgeSubmitting) return;
    const formEl = e.currentTarget;
    setPledgeFormError(null);
    setPledgeSuccess(null);

    const trimmedDonor = pledgeDonorName.trim();
    const trimmedEmail = pledgeDonorEmail.trim();
    const nextErrors: FieldErrors<PledgeField> = {};

    if (!pledgeFundId) {
      nextErrors.fundId = "Please select a pledge fund.";
    }
    if (!trimmedDonor) {
      nextErrors.donorName = "Donor name is required.";
    } else if (trimmedDonor.length > 160) {
      nextErrors.donorName = "Donor name must be 160 characters or fewer.";
    }
    if (trimmedEmail) {
      if (trimmedEmail.length > 255) {
        nextErrors.donorEmail = "Email must be 255 characters or fewer.";
      } else if (!isValidEmail(trimmedEmail)) {
        nextErrors.donorEmail = "Please enter a valid email address.";
      }
    }
    const centavos = parsePositiveCentavos(pledgeAmountPesos, 1);
    if (centavos === null) {
      nextErrors.amountCentavos = "Please enter a valid positive pledge amount.";
    }
    if (!isValidIsoDate(pledgeStartDate)) {
      nextErrors.startDate = "Please enter a valid start date.";
    }

    if (Object.keys(nextErrors).length > 0 || centavos === null) {
      setPledgeFieldErrors(nextErrors);
      setPledgeFormError("Please review the highlighted fields below.");
      focusFirstInvalidField(formEl);
      return;
    }

    setPledgeFieldErrors({});
    setPledgeSubmitting(true);
    try {
      const res = await fetch("/api/admin/pledges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId: pledgeFundId,
          donorName: trimmedDonor,
          donorEmail: trimmedEmail || null,
          amountCentavos: centavos,
          frequency: pledgeFrequency,
          startDate: pledgeStartDate.trim(),
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<PledgeField>(data, {
          fallback: "Failed to create pledge.",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            fundId: "fundId",
            donorName: "donorName",
            donorEmail: "donorEmail",
            amountCentavos: "amountCentavos",
            frequency: "frequency",
            startDate: "startDate",
          },
        });
        setPledgeFieldErrors(parsed.fieldErrors);
        setPledgeFormError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setPledgeFieldErrors({});
      setPledgeDonorName("");
      setPledgeDonorEmail("");
      setPledgeAmountPesos("");
      setPledgeSuccess("Recurring pledge created.");
      toast.success("Recurring pledge created.");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while creating pledge.";
      setPledgeFormError(msg);
      toast.error(msg);
    } finally {
      setPledgeSubmitting(false);
    }
  }

  function openEditPledge(p: PledgeRow) {
    setEditingPledge(p);
    setEditPledgeDonorName(p.donorName);
    setEditPledgeFundId(p.fundId);
    setEditPledgeAmountPesos((p.amountCentavos / 100).toFixed(2));
    setEditPledgeFrequency(p.frequency);
    setEditPledgeStatus(p.status);
    setEditPledgeStartDate(p.startDate);
    setEditPledgeEndDate(p.endDate ?? "");
    setEditPledgeError(null);
    setEditPledgeFieldErrors({});
  }

  async function submitEditPledge(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPledge || editPledgeSubmitting) return;
    const formEl = e.currentTarget;
    setEditPledgeError(null);

    const trimmedDonor = editPledgeDonorName.trim();
    const trimmedStart = editPledgeStartDate.trim();
    const trimmedEnd = editPledgeEndDate.trim();
    const nextErrors: FieldErrors<EditPledgeField> = {};

    if (!trimmedDonor) {
      nextErrors.donorName = "Donor name is required.";
    } else if (trimmedDonor.length > 160) {
      nextErrors.donorName = "Donor name must be 160 characters or fewer.";
    }
    if (!editPledgeFundId) {
      nextErrors.fundId = "Please select a fund.";
    }
    const centavos = parsePositiveCentavos(editPledgeAmountPesos, 1);
    if (centavos === null) {
      nextErrors.amountCentavos = "Please enter a valid positive amount.";
    }
    if (!isValidIsoDate(trimmedStart)) {
      nextErrors.startDate = "Please enter a valid start date.";
    }
    if (trimmedEnd) {
      if (!isValidIsoDate(trimmedEnd)) {
        nextErrors.endDate = "Please enter a valid end date.";
      } else if (isValidIsoDate(trimmedStart) && trimmedEnd < trimmedStart) {
        nextErrors.endDate = "End date cannot be earlier than start date.";
      }
    }

    if (Object.keys(nextErrors).length > 0 || centavos === null) {
      setEditPledgeFieldErrors(nextErrors);
      setEditPledgeError(
        nextErrors.endDate ?? "Please review the highlighted fields below."
      );
      focusFirstInvalidField(formEl);
      return;
    }

    setEditPledgeFieldErrors({});
    setEditPledgeSubmitting(true);
    try {
      const res = await fetch(`/api/admin/pledges/${editingPledge.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          donorName: trimmedDonor,
          fundId: editPledgeFundId,
          amountCentavos: centavos,
          frequency: editPledgeFrequency,
          status: editPledgeStatus,
          startDate: trimmedStart,
          endDate: trimmedEnd || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<EditPledgeField>(data, {
          fallback: "Failed to update pledge.",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            donorName: "donorName",
            fundId: "fundId",
            amountCentavos: "amountCentavos",
            frequency: "frequency",
            status: "status",
            startDate: "startDate",
            endDate: "endDate",
          },
        });
        setEditPledgeFieldErrors(parsed.fieldErrors);
        setEditPledgeError(parsed.formError);
        toast.error(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formEl);
        }
        return;
      }
      setEditPledgeFieldErrors({});
      setEditingPledge(null);
      setPledgeSuccess("Recurring pledge updated.");
      toast.success("Recurring pledge updated.");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while updating pledge.";
      setEditPledgeError(msg);
      toast.error(msg);
    } finally {
      setEditPledgeSubmitting(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      let doneMsg = "";

      switch (confirmState.kind) {
        case "DISABLE_FUND":
        case "ENABLE_FUND": {
          const isActive = confirmState.kind === "ENABLE_FUND";
          res = await fetch(`/api/admin/funds/${confirmState.fund.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isActive }),
          });
          doneMsg = isActive
            ? `Reactivated fund ${confirmState.fund.code}.`
            : `Deactivated fund ${confirmState.fund.code}.`;
          break;
        }
        case "DELETE_FUND": {
          res = await fetch(`/api/admin/funds/${confirmState.fund.id}`, {
            method: "DELETE",
          });
          doneMsg = `Deleted fund ${confirmState.fund.code}.`;
          break;
        }
        case "VERIFY_DONATION": {
          res = await fetch(`/api/admin/donations/${confirmState.donation.id}/verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ decision: "CONFIRMED" }),
          });
          doneMsg = `Verified donation ${confirmState.donation.trackingCode} and issued Official Receipt.`;
          break;
        }
        case "PAUSE_PLEDGE":
        case "RESUME_PLEDGE": {
          const status = confirmState.kind === "PAUSE_PLEDGE" ? "PAUSED" : "ACTIVE";
          res = await fetch(`/api/admin/pledges/${confirmState.pledge.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status }),
          });
          doneMsg =
            status === "PAUSED"
              ? `Paused pledge ${confirmState.pledge.trackingCode}.`
              : `Resumed pledge ${confirmState.pledge.trackingCode}.`;
          break;
        }
        case "DELETE_PLEDGE": {
          res = await fetch(`/api/admin/pledges/${confirmState.pledge.id}`, {
            method: "DELETE",
          });
          doneMsg = `Deleted pledge ${confirmState.pledge.trackingCode}.`;
          break;
        }
      }

      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Action failed.";
        setConfirmError(msg);
        toast.error(msg);
        return;
      }

      if (
        confirmState.kind === "DISABLE_FUND" ||
        confirmState.kind === "ENABLE_FUND" ||
        confirmState.kind === "DELETE_FUND"
      ) {
        setFundSuccess(doneMsg);
      } else if (confirmState.kind === "VERIFY_DONATION") {
        setQueueMessage(doneMsg);
      } else {
        setPledgeSuccess(doneMsg);
      }
      toast.success(doneMsg);

      setConfirmState(null);
      invalidateCache("admin:finance:");
      invalidateCache("admin:offertory");
      invalidateCache("admin:audit");
      await loadData();
    } catch {
      const msg = "Network error while executing action.";
      setConfirmError(msg);
      toast.error(msg);
    } finally {
      setConfirmBusy(false);
    }
  }

  const confirmCopy = (() => {
    if (!confirmState) {
      return { title: "", description: "", confirmLabel: "", tone: "danger" as const };
    }
    switch (confirmState.kind) {
      case "DISABLE_FUND":
        return {
          title: "Deactivate Parish Fund",
          description: `Deactivate ${confirmState.fund.code} (${confirmState.fund.name})? Historical receipts and ledger reports remain intact, and the fund will be hidden from new donations.`,
          confirmLabel: "Confirm Deactivation",
          tone: "danger" as const,
        };
      case "ENABLE_FUND":
        return {
          title: "Reactivate Parish Fund",
          description: `Reactivate ${confirmState.fund.code} (${confirmState.fund.name}) so it can accept new donations and pledges?`,
          confirmLabel: "Confirm Reactivation",
          tone: "primary" as const,
        };
      case "DELETE_FUND":
        return {
          title: "Delete Parish Fund",
          description: `Permanently delete ${confirmState.fund.code} (${confirmState.fund.name})? Funds linked to existing donations, pledges, receipts, or ledger entries cannot be deleted and must be deactivated instead.`,
          confirmLabel: "Confirm Delete",
          tone: "danger" as const,
        };
      case "VERIFY_DONATION":
        return {
          title: "Confirm Bank Transfer Verification",
          description: `Verify bank transfer ${confirmState.donation.trackingCode} from ${confirmState.donation.donorName} for PHP ${(confirmState.donation.amountCentavos / 100).toFixed(2)}? This will permanently issue an Official Receipt and post income to the ledger.`,
          confirmLabel: "Confirm Verification",
          tone: "primary" as const,
        };
      case "PAUSE_PLEDGE":
        return {
          title: "Pause Recurring Pledge",
          description: `Pause pledge ${confirmState.pledge.trackingCode} from ${confirmState.pledge.donorName}?`,
          confirmLabel: "Confirm Pause",
          tone: "danger" as const,
        };
      case "RESUME_PLEDGE":
        return {
          title: "Resume Recurring Pledge",
          description: `Resume pledge ${confirmState.pledge.trackingCode} from ${confirmState.pledge.donorName}?`,
          confirmLabel: "Confirm Resume",
          tone: "primary" as const,
        };
      case "DELETE_PLEDGE":
        return {
          title: "Delete Recurring Pledge",
          description: `Permanently delete pledge ${confirmState.pledge.trackingCode} (${confirmState.pledge.donorName})? Pledges linked to existing donations cannot be deleted and should be cancelled instead.`,
          confirmLabel: "Confirm Delete",
          tone: "danger" as const,
        };
    }
  })();

  if (!canRead) {
    return (
      <AccessRestrictedCard message="You do not have permission to view parish funds, donations, or recurring pledges." />
    );
  }

  const pendingBankCount = donations.filter((d) => d.status === "PENDING_VERIFICATION").length;

  return (
    <div className="space-y-6">
      <AdminWorkspaceBar
        eyebrow="Parish Stewardship"
        title="Giving, Funds & Pledges"
        subtitle="Record walk-in cash offerings, configure parish funds, verify transfer proofs, and manage recurring pledges."
        activeSection={activeSection}
        onSelect={selectSection}
        sections={[
          { id: "walkin", label: "Walk-In & Funds", count: funds.length },
          {
            id: "donations",
            label: "Donations Queue",
            count: donations.length,
            tone: pendingBankCount > 0 ? "alert" : "default",
          },
          { id: "pledges", label: "Recurring Pledges", count: pledges.length },
        ]}
      />

      {loadError && <FormAlert tone="error">{loadError}</FormAlert>}

      {(activeSection === "all" || activeSection === "walkin") && (
      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Walk-In Cash Donation & Instant Official Receipt"
          subtitle="Issues an immediate gapless LOC- or WEB- PDF Official Receipt (works offline)."
        >
          {canWalkIn ? (
            <form onSubmit={recordWalkIn} noValidate className="space-y-4 text-sm">
              <FormField
                id="walkin-fund"
                label="Fund"
                required
                error={walkInFieldErrors.fundId}
              >
                <Select
                  id="walkin-fund"
                  value={fundId}
                  onChange={(e) => {
                    setFundId(e.target.value);
                    setWalkInFieldErrors((prev) => omitFieldError(prev, "fundId"));
                  }}
                  required
                  invalid={Boolean(walkInFieldErrors.fundId)}
                  aria-describedby={getFieldDescribedBy(
                    "walkin-fund",
                    walkInFieldErrors.fundId
                  )}
                >
                  {activeFunds.length === 0 && (
                    <option value="" disabled>
                      No active funds available
                    </option>
                  )}
                  {activeFunds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.code})
                    </option>
                  ))}
                </Select>
              </FormField>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id="walkin-donor"
                  label="Donor Full Name"
                  required
                  error={walkInFieldErrors.donorName}
                >
                  <Input
                    id="walkin-donor"
                    type="text"
                    required
                    maxLength={160}
                    placeholder="Donor Full Name"
                    value={donorName}
                    onChange={(e) => {
                      setDonorName(e.target.value);
                      setWalkInFieldErrors((prev) => omitFieldError(prev, "donorName"));
                    }}
                    invalid={Boolean(walkInFieldErrors.donorName)}
                    aria-describedby={getFieldDescribedBy(
                      "walkin-donor",
                      walkInFieldErrors.donorName
                    )}
                  />
                </FormField>

                <FormField
                  id="walkin-amount"
                  label="Amount (PHP)"
                  required
                  error={walkInFieldErrors.amountCentavos}
                >
                  <Input
                    id="walkin-amount"
                    type="number"
                    min="0.01"
                    max={1_000_000_000}
                    step="0.01"
                    required
                    leftAdornment="₱"
                    hideNumberSpinners
                    placeholder="Amount (PHP)"
                    value={amountPesos}
                    onChange={(e) => {
                      setAmountPesos(e.target.value);
                      setWalkInFieldErrors((prev) => omitFieldError(prev, "amountCentavos"));
                    }}
                    invalid={Boolean(walkInFieldErrors.amountCentavos)}
                    aria-describedby={getFieldDescribedBy(
                      "walkin-amount",
                      walkInFieldErrors.amountCentavos
                    )}
                    className="tabular-nums"
                  />
                </FormField>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  id="walkin-email"
                  label="Email"
                  optionalLabel="optional"
                  error={walkInFieldErrors.donorEmail}
                >
                  <Input
                    id="walkin-email"
                    type="email"
                    maxLength={255}
                    placeholder="Email (optional)"
                    value={donorEmail}
                    onChange={(e) => {
                      setDonorEmail(e.target.value);
                      setWalkInFieldErrors((prev) => omitFieldError(prev, "donorEmail"));
                    }}
                    invalid={Boolean(walkInFieldErrors.donorEmail)}
                    aria-describedby={getFieldDescribedBy(
                      "walkin-email",
                      walkInFieldErrors.donorEmail
                    )}
                  />
                </FormField>

                <FormField
                  id="walkin-notes"
                  label="Notes"
                  optionalLabel="optional"
                  error={walkInFieldErrors.notes}
                >
                  <Input
                    id="walkin-notes"
                    type="text"
                    maxLength={500}
                    placeholder="Notes (optional)"
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value);
                      setWalkInFieldErrors((prev) => omitFieldError(prev, "notes"));
                    }}
                    invalid={Boolean(walkInFieldErrors.notes)}
                    aria-describedby={getFieldDescribedBy(
                      "walkin-notes",
                      walkInFieldErrors.notes
                    )}
                  />
                </FormField>
              </div>

              <FormField
                id="walkin-proof"
                label="Supporting Document / Slip"
                optionalLabel="optional"
                hint={`JPEG, PNG, WebP, or PDF up to ${MAX_ATTACHMENT_MB} MB.`}
                error={walkInFieldErrors.proof}
              >
                <FileDropzone
                  id="walkin-proof"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,image/jpeg,image/png,image/webp,application/pdf"
                  file={walkInProof}
                  onFileChange={handleProofChange}
                  maxMb={MAX_ATTACHMENT_MB}
                  invalid={Boolean(walkInFieldErrors.proof)}
                  describedBy={getFieldDescribedBy(
                    "walkin-proof",
                    walkInFieldErrors.proof,
                    `JPEG, PNG, WebP, or PDF up to ${MAX_ATTACHMENT_MB} MB.`
                  )}
                  labels={{
                    acceptedFormats: `JPG, PNG, WebP, or PDF (max ${MAX_ATTACHMENT_MB} MB)`,
                  }}
                />
              </FormField>

              {walkInError && <FormAlert tone="error">{walkInError}</FormAlert>}
              {receiptUrl && (
                <FormAlert tone="success">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="tabular-nums text-xs font-semibold">
                      Issued OR: <span className="font-mono">{orNumber}</span>
                    </span>
                    <a
                      href={receiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="whitespace-nowrap rounded-lg bg-olive px-3 py-1.5 text-xs font-semibold text-walnut-ink transition-colors hover:opacity-90"
                    >
                      Print PDF Receipt
                    </a>
                  </div>
                </FormAlert>
              )}
              <button
                type="submit"
                disabled={walkInSubmitting || activeFunds.length === 0}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {walkInSubmitting ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    <span>Recording...</span>
                  </>
                ) : (
                  "Record & Issue OR"
                )}
              </button>
            </form>
          ) : (
            <p className="text-xs text-muted-stone">
              Your role has read-only access to donation records.
            </p>
          )}
        </Card>

        <Card
          title="Parish Funds"
          subtitle="Configure active fund designations."
          action={<InlineRefreshBadge visible={refreshing} />}
        >
          {canManageFunds && (
            <form onSubmit={createFund} noValidate className="mb-4 space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-12">
                <FormField
                  id="fund-code"
                  label="Code"
                  required
                  className="sm:col-span-4"
                  error={fundFieldErrors.code}
                >
                  <Input
                    id="fund-code"
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    placeholder="Code (YOUTH)"
                    value={newFundCode}
                    onChange={(e) => {
                      setNewFundCode(e.target.value);
                      setFundFieldErrors((prev) => omitFieldError(prev, "code"));
                    }}
                    invalid={Boolean(fundFieldErrors.code)}
                    aria-describedby={getFieldDescribedBy("fund-code", fundFieldErrors.code)}
                  />
                </FormField>

                <FormField
                  id="fund-name"
                  label="Fund Name"
                  required
                  className="sm:col-span-8"
                  error={fundFieldErrors.name}
                >
                  <Input
                    id="fund-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="Fund Name"
                    value={newFundName}
                    onChange={(e) => {
                      setNewFundName(e.target.value);
                      setFundFieldErrors((prev) => omitFieldError(prev, "name"));
                    }}
                    invalid={Boolean(fundFieldErrors.name)}
                    aria-describedby={getFieldDescribedBy("fund-name", fundFieldErrors.name)}
                  />
                </FormField>

                <FormField
                  id="fund-desc"
                  label="Description"
                  optionalLabel="optional"
                  className="sm:col-span-7"
                  error={fundFieldErrors.description}
                >
                  <Input
                    id="fund-desc"
                    type="text"
                    maxLength={500}
                    placeholder="Description (optional)"
                    value={newFundDesc}
                    onChange={(e) => {
                      setNewFundDesc(e.target.value);
                      setFundFieldErrors((prev) => omitFieldError(prev, "description"));
                    }}
                    invalid={Boolean(fundFieldErrors.description)}
                    aria-describedby={getFieldDescribedBy(
                      "fund-desc",
                      fundFieldErrors.description
                    )}
                  />
                </FormField>

                <FormField
                  id="fund-goal"
                  label="Target Goal (PHP)"
                  optionalLabel="optional"
                  className="sm:col-span-5"
                  error={fundFieldErrors.goalCentavos}
                >
                  <Input
                    id="fund-goal"
                    type="number"
                    min="1"
                    max={1_000_000_000}
                    step="0.01"
                    leftAdornment="₱"
                    hideNumberSpinners
                    placeholder="Goal PHP (optional)"
                    value={newFundGoalPhp}
                    onChange={(e) => {
                      setNewFundGoalPhp(e.target.value);
                      setFundFieldErrors((prev) => omitFieldError(prev, "goalCentavos"));
                    }}
                    invalid={Boolean(fundFieldErrors.goalCentavos)}
                    aria-describedby={getFieldDescribedBy(
                      "fund-goal",
                      fundFieldErrors.goalCentavos
                    )}
                    className="tabular-nums"
                  />
                </FormField>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={fundSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
                >
                  {fundSubmitting ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      <span>Adding...</span>
                    </>
                  ) : (
                    "Add Fund"
                  )}
                </button>
              </div>

              {fundError && <FormAlert tone="error">{fundError}</FormAlert>}
            </form>
          )}

          {fundSuccess && (
            <FormAlert tone="success" className="mb-4">
              {fundSuccess}
            </FormAlert>
          )}

          {loading ? (
            <SectionLoader label="Loading parish funds..." rows={3} />
          ) : (
            <ul className="divide-y divide-parchment text-sm">
              {funds.length === 0 ? (
                <li className="py-4 text-center text-xs text-muted-stone">No parish funds configured yet.</li>
              ) : (
                funds.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <div>
                        <strong className="font-mono text-xs text-umber">{f.code}</strong>
                        <span className="text-muted-stone">: </span>
                        <span className="text-ink">{f.name}</span>
                      </div>
                      {f.description && (
                        <div className="mt-0.5 text-xs text-muted-stone">{f.description}</div>
                      )}
                      <div className="tabular-nums mt-0.5 text-[11px] font-medium text-brass-deep">
                        {f.goalCentavos
                          ? `Goal: PHP ${(f.goalCentavos / 100).toLocaleString("en-PH", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}`
                          : "Ongoing fund (no fixed goal)"}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={f.isActive ? "ACTIVE" : "INACTIVE"} />
                      {canManageFunds && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditFund(f)}
                            className="whitespace-nowrap rounded-full border border-chiseled bg-paper px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
                          >
                            Edit
                          </button>
                          {f.isActive ? (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ kind: "DISABLE_FUND", fund: f });
                              }}
                              className="whitespace-nowrap rounded-full bg-brass-deep px-2.5 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Disable
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ kind: "ENABLE_FUND", fund: f });
                              }}
                              className="whitespace-nowrap rounded-full bg-olive px-2.5 py-1 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Enable
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmError(null);
                              setConfirmState({ kind: "DELETE_FUND", fund: f });
                            }}
                            className="whitespace-nowrap rounded-full bg-crimson px-2.5 py-1 text-xs font-semibold text-walnut-ink transition-colors hover:bg-crimson-deep"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))
              )}
            </ul>
          )}
        </Card>
      </div>
      )}

      {(activeSection === "all" || activeSection === "donations") && (
      <Card
        title="Recent Donations & Bank Proof Verification Queue"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {queueMessage && (
          <FormAlert tone="success" className="mb-4">
            {queueMessage}
          </FormAlert>
        )}
        {loading ? (
          <SectionLoader label="Loading donations queue..." rows={4} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-2.5 pr-4 font-semibold">Tracking</th>
                <th className="py-2.5 pr-4 font-semibold">Donor</th>
                <th className="py-2.5 pr-4 font-semibold">Fund</th>
                <th className="py-2.5 pr-4 font-semibold">Amount</th>
                <th className="py-2.5 pr-4 font-semibold">Channel</th>
                <th className="py-2.5 pr-4 font-semibold">Proof / Receipt</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {donations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-muted-stone">
                    No donations recorded yet.
                  </td>
                </tr>
              ) : (
                donations.map((d) => (
                  <tr key={d.id} className="hover:bg-limestone">
                    <td className="py-3 pr-4 font-mono text-umber">{d.trackingCode}</td>
                    <td className="py-3 pr-4 font-medium text-ink">{d.donorName}</td>
                    <td className="py-3 pr-4 text-muted-stone">
                      {d.fundCode ? `${d.fundCode}` : "—"}
                    </td>
                    <td className="tabular-nums py-3 pr-4 font-medium">
                      PHP {(d.amountCentavos / 100).toFixed(2)}
                    </td>
                    <td className="py-3 pr-4 text-muted-stone">{d.channel}</td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {d.proofAttachmentId && (
                          <a
                            href={`/api/admin/documents/${d.proofAttachmentId}/download`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-6 items-center whitespace-nowrap rounded-md border border-chiseled bg-paper px-2 py-1 font-medium text-umber underline decoration-brass-deep underline-offset-2 transition-colors hover:bg-travertine"
                          >
                            View Proof
                          </a>
                        )}
                        {d.receiptId && d.orNumber && (
                          <a
                            href={`/api/admin/receipts/${d.receiptId}/pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-6 items-center whitespace-nowrap rounded-md border border-olive/25 bg-olive-wash px-2 py-1 font-mono font-medium text-olive underline underline-offset-2 transition-opacity hover:opacity-90"
                          >
                            {d.orNumber}
                          </a>
                        )}
                        {!d.proofAttachmentId && !d.receiptId && (
                          <span className="text-muted-stone">—</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap gap-2">
                        {d.status === "PENDING_VERIFICATION" && canVerify && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ kind: "VERIFY_DONATION", donation: d });
                              }}
                              className="whitespace-nowrap rounded-lg bg-olive px-2.5 py-1 font-semibold text-walnut-ink hover:opacity-90"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingDonation(d);
                                setRejectReason("");
                                setRejectError(null);
                              }}
                              className="whitespace-nowrap rounded-lg bg-crimson px-2.5 py-1 font-semibold text-walnut-ink hover:bg-crimson-deep"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {d.status === "CONFIRMED" &&
                          d.receiptId &&
                          d.receiptStatus === "ISSUED" &&
                          canVoid && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidingDonation(d);
                                setVoidReason("");
                                setVoidError(null);
                              }}
                              className="whitespace-nowrap rounded-lg bg-crimson px-2.5 py-1 font-semibold text-walnut-ink hover:bg-crimson-deep"
                            >
                              Void
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        )}
      </Card>
      )}

      {(activeSection === "all" || activeSection === "pledges") && (
      <Card
        eyebrow="Sustaining Stewardship"
        title="Recurring Pledges"
        subtitle="Record parishioner pledge commitments, adjust schedules, or pause/cancel pledges."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canWalkIn && (
          <form onSubmit={createPledge} noValidate className="mb-6 space-y-4 text-sm">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField
                id="pledge-fund"
                label="Pledge Fund"
                required
                error={pledgeFieldErrors.fundId}
              >
                <Select
                  id="pledge-fund"
                  value={pledgeFundId}
                  onChange={(e) => {
                    setPledgeFundId(e.target.value);
                    setPledgeFieldErrors((prev) => omitFieldError(prev, "fundId"));
                  }}
                  required
                  invalid={Boolean(pledgeFieldErrors.fundId)}
                  aria-describedby={getFieldDescribedBy(
                    "pledge-fund",
                    pledgeFieldErrors.fundId
                  )}
                >
                  {activeFunds.length === 0 && (
                    <option value="" disabled>
                      No active funds available
                    </option>
                  )}
                  {activeFunds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.code})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField
                id="pledge-donor"
                label="Pledge Donor Name"
                required
                error={pledgeFieldErrors.donorName}
              >
                <Input
                  id="pledge-donor"
                  type="text"
                  required
                  maxLength={160}
                  placeholder="Pledge Donor Name"
                  value={pledgeDonorName}
                  onChange={(e) => {
                    setPledgeDonorName(e.target.value);
                    setPledgeFieldErrors((prev) => omitFieldError(prev, "donorName"));
                  }}
                  invalid={Boolean(pledgeFieldErrors.donorName)}
                  aria-describedby={getFieldDescribedBy(
                    "pledge-donor",
                    pledgeFieldErrors.donorName
                  )}
                />
              </FormField>

              <FormField
                id="pledge-donor-email"
                label="Donor Email"
                optionalLabel="optional"
                error={pledgeFieldErrors.donorEmail}
              >
                <Input
                  id="pledge-donor-email"
                  type="email"
                  maxLength={255}
                  placeholder="donor@example.com"
                  value={pledgeDonorEmail}
                  onChange={(e) => {
                    setPledgeDonorEmail(e.target.value);
                    setPledgeFieldErrors((prev) => omitFieldError(prev, "donorEmail"));
                  }}
                  invalid={Boolean(pledgeFieldErrors.donorEmail)}
                  aria-describedby={getFieldDescribedBy(
                    "pledge-donor-email",
                    pledgeFieldErrors.donorEmail
                  )}
                />
              </FormField>

              <FormField
                id="pledge-amount"
                label="Pledge Amount (PHP)"
                required
                error={pledgeFieldErrors.amountCentavos}
              >
                <Input
                  id="pledge-amount"
                  type="number"
                  min="0.01"
                  max={1_000_000_000}
                  step="0.01"
                  required
                  leftAdornment="₱"
                  hideNumberSpinners
                  placeholder="Recurring PHP (e.g. 500)"
                  value={pledgeAmountPesos}
                  onChange={(e) => {
                    setPledgeAmountPesos(e.target.value);
                    setPledgeFieldErrors((prev) => omitFieldError(prev, "amountCentavos"));
                  }}
                  invalid={Boolean(pledgeFieldErrors.amountCentavos)}
                  aria-describedby={getFieldDescribedBy(
                    "pledge-amount",
                    pledgeFieldErrors.amountCentavos
                  )}
                  className="tabular-nums"
                />
              </FormField>

              <FormField
                id="pledge-frequency"
                label="Frequency"
                error={pledgeFieldErrors.frequency}
              >
                <Select
                  id="pledge-frequency"
                  value={pledgeFrequency}
                  onChange={(e) => {
                    setPledgeFrequency(e.target.value as PledgeFrequency);
                    setPledgeFieldErrors((prev) => omitFieldError(prev, "frequency"));
                  }}
                  invalid={Boolean(pledgeFieldErrors.frequency)}
                  aria-describedby={getFieldDescribedBy(
                    "pledge-frequency",
                    pledgeFieldErrors.frequency
                  )}
                >
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="ANNUAL">Annual</option>
                </Select>
              </FormField>

              <FormField
                id="pledge-start"
                label="Start Date (PHT)"
                required
                error={pledgeFieldErrors.startDate}
              >
                <Input
                  id="pledge-start"
                  type="date"
                  required
                  value={pledgeStartDate}
                  onChange={(e) => {
                    setPledgeStartDate(e.target.value);
                    setPledgeFieldErrors((prev) => omitFieldError(prev, "startDate"));
                  }}
                  invalid={Boolean(pledgeFieldErrors.startDate)}
                  aria-describedby={getFieldDescribedBy(
                    "pledge-start",
                    pledgeFieldErrors.startDate
                  )}
                />
              </FormField>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pledgeSubmitting || activeFunds.length === 0}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {pledgeSubmitting ? (
                  <>
                    <Spinner className="h-3.5 w-3.5" />
                    <span>Saving...</span>
                  </>
                ) : (
                  "Create Pledge"
                )}
              </button>
            </div>
          </form>
        )}

        {pledgeLoadError && (
          <FormAlert tone="error" className="mb-4">
            {pledgeLoadError}
          </FormAlert>
        )}
        {pledgeFormError && (
          <FormAlert tone="error" className="mb-4">
            {pledgeFormError}
          </FormAlert>
        )}
        {pledgeSuccess && (
          <FormAlert tone="success" className="mb-4">
            {pledgeSuccess}
          </FormAlert>
        )}

        {loading ? (
          <SectionLoader label="Loading recurring pledges..." rows={3} />
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-chiseled text-muted-stone">
              <tr>
                <th className="py-2.5 pr-4 font-semibold">Tracking</th>
                <th className="py-2.5 pr-4 font-semibold">Donor</th>
                <th className="py-2.5 pr-4 font-semibold">Fund</th>
                <th className="py-2.5 pr-4 font-semibold">Amount</th>
                <th className="py-2.5 pr-4 font-semibold">Frequency</th>
                <th className="py-2.5 pr-4 font-semibold">Start Date</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment">
              {pledges.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-muted-stone">
                    No recurring pledges recorded yet.
                  </td>
                </tr>
              ) : (
                pledges.map((p) => (
                  <tr key={p.id} className="hover:bg-limestone">
                    <td className="py-3 pr-4 font-mono text-umber">{p.trackingCode}</td>
                    <td className="py-3 pr-4 font-medium text-ink">{p.donorName}</td>
                    <td className="py-3 pr-4 text-muted-stone">{p.fundCode ?? "—"}</td>
                    <td className="tabular-nums py-3 pr-4 font-medium">
                      PHP {(p.amountCentavos / 100).toFixed(2)}
                    </td>
                    <td className="py-3 pr-4 text-muted-stone">{p.frequency}</td>
                    <td className="tabular-nums py-3 pr-4 text-muted-stone">{p.startDate}</td>
                    <td className="py-3 pr-4">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="py-3">
                      {canVerify && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => openEditPledge(p)}
                            className="whitespace-nowrap rounded-full border border-chiseled bg-paper px-2.5 py-1 font-semibold text-ink transition-colors hover:bg-travertine"
                          >
                            Edit
                          </button>
                          {p.status === "ACTIVE" && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ kind: "PAUSE_PLEDGE", pledge: p });
                              }}
                              className="whitespace-nowrap rounded-full bg-brass-deep px-2.5 py-1 font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Pause
                            </button>
                          )}
                          {p.status === "PAUSED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmError(null);
                                setConfirmState({ kind: "RESUME_PLEDGE", pledge: p });
                              }}
                              className="whitespace-nowrap rounded-full bg-olive px-2.5 py-1 font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                            >
                              Resume
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmError(null);
                              setConfirmState({ kind: "DELETE_PLEDGE", pledge: p });
                            }}
                            className="whitespace-nowrap rounded-full bg-crimson px-2.5 py-1 font-semibold text-walnut-ink transition-colors hover:bg-crimson-deep"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        )}
      </Card>
      )}

      <FormModal
        open={editingFund !== null}
        title={editingFund ? `Edit Parish Fund (${editingFund.code})` : "Edit Parish Fund"}
        onClose={() => {
          setEditFundFieldErrors({});
          setEditFundError(null);
          setEditingFund(null);
        }}
        busy={editFundSubmitting}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={editFundSubmitting}
              onClick={() => {
                setEditFundFieldErrors({});
                setEditFundError(null);
                setEditingFund(null);
              }}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-fund-form"
              disabled={editFundSubmitting}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
            >
              {editFundSubmitting ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Fund"
              )}
            </button>
          </>
        }
      >
        <form
          id="edit-fund-form"
          onSubmit={submitEditFund}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="edit-fund-name"
            label="Fund Name"
            required
            error={editFundFieldErrors.name}
          >
            <Input
              id="edit-fund-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={editFundName}
              onChange={(e) => {
                setEditFundName(e.target.value);
                setEditFundFieldErrors((prev) => omitFieldError(prev, "name"));
              }}
              invalid={Boolean(editFundFieldErrors.name)}
              aria-describedby={getFieldDescribedBy(
                "edit-fund-name",
                editFundFieldErrors.name
              )}
            />
          </FormField>

          <FormField
            id="edit-fund-desc"
            label="Description"
            optionalLabel="optional"
            charCount={{ current: editFundDesc.length, max: 500 }}
            error={editFundFieldErrors.description}
          >
            <Textarea
              id="edit-fund-desc"
              rows={2}
              maxLength={500}
              value={editFundDesc}
              onChange={(e) => {
                setEditFundDesc(e.target.value);
                setEditFundFieldErrors((prev) => omitFieldError(prev, "description"));
              }}
              invalid={Boolean(editFundFieldErrors.description)}
              aria-describedby={getFieldDescribedBy(
                "edit-fund-desc",
                editFundFieldErrors.description
              )}
            />
          </FormField>

          <FormField
            id="edit-fund-goal"
            label="Target Goal (PHP)"
            optionalLabel="optional"
            hint="Leave blank for ongoing funds with no fixed target goal."
            error={editFundFieldErrors.goalCentavos}
          >
            <Input
              id="edit-fund-goal"
              type="number"
              min="1"
              max={1_000_000_000}
              step="0.01"
              leftAdornment="₱"
              hideNumberSpinners
              placeholder="Leave blank for ongoing fund"
              value={editFundGoalPhp}
              onChange={(e) => {
                setEditFundGoalPhp(e.target.value);
                setEditFundFieldErrors((prev) => omitFieldError(prev, "goalCentavos"));
              }}
              invalid={Boolean(editFundFieldErrors.goalCentavos)}
              aria-describedby={getFieldDescribedBy(
                "edit-fund-goal",
                editFundFieldErrors.goalCentavos,
                "Leave blank for ongoing funds with no fixed target goal."
              )}
              className="tabular-nums"
            />
          </FormField>

          <CheckboxCard
            id="edit-fund-public"
            label="Allow on public giving page"
            checked={editFundPublic}
            onChange={(e) => setEditFundPublic(e.target.checked)}
          />

          <FormField id="edit-fund-status" label="Status">
            <Select
              id="edit-fund-status"
              value={editFundActive ? "ACTIVE" : "INACTIVE"}
              onChange={(e) => setEditFundActive(e.target.value === "ACTIVE")}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </FormField>

          {editFundError && <FormAlert tone="error">{editFundError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={rejectingDonation !== null}
        title="Reject Bank Transfer"
        subtitle={
          rejectingDonation
            ? `Rejecting ${rejectingDonation.trackingCode} from ${rejectingDonation.donorName} (PHP ${(rejectingDonation.amountCentavos / 100).toFixed(2)}) will notify the donor.`
            : undefined
        }
        onClose={() => {
          setRejectFieldErrors({});
          setRejectError(null);
          setRejectingDonation(null);
        }}
        busy={rejectSubmitting}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={rejectSubmitting}
              onClick={() => {
                setRejectFieldErrors({});
                setRejectError(null);
                setRejectingDonation(null);
              }}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reject-donation-form"
              disabled={rejectSubmitting}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-crimson-deep disabled:opacity-60"
            >
              {rejectSubmitting ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Rejecting...</span>
                </>
              ) : (
                "Confirm Rejection"
              )}
            </button>
          </>
        }
      >
        <form
          id="reject-donation-form"
          onSubmit={submitRejectDonation}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="reject-reason"
            label="Rejection Reason"
            required
            hint="Minimum 3 characters."
            charCount={{ current: rejectReason.length, max: 500 }}
            error={rejectFieldErrors.reason}
          >
            <Textarea
              id="reject-reason"
              required
              minLength={3}
              maxLength={500}
              rows={3}
              value={rejectReason}
              onChange={(e) => {
                setRejectReason(e.target.value);
                setRejectFieldErrors((prev) => omitFieldError(prev, "reason"));
              }}
              invalid={Boolean(rejectFieldErrors.reason)}
              aria-describedby={getFieldDescribedBy(
                "reject-reason",
                rejectFieldErrors.reason,
                "Minimum 3 characters."
              )}
            />
          </FormField>

          {rejectError && <FormAlert tone="error">{rejectError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={voidingDonation !== null}
        title={
          voidingDonation
            ? `Void Official Receipt (${voidingDonation.orNumber})`
            : "Void Official Receipt"
        }
        subtitle={
          voidingDonation
            ? `Voiding ${voidingDonation.orNumber} for ${voidingDonation.donorName} (PHP ${(voidingDonation.amountCentavos / 100).toFixed(2)}) permanently marks the receipt and donation as voided and posts an append-only void reversal to the ledger.`
            : undefined
        }
        onClose={() => {
          setVoidFieldErrors({});
          setVoidError(null);
          setVoidingDonation(null);
        }}
        busy={voidSubmitting}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={voidSubmitting}
              onClick={() => {
                setVoidFieldErrors({});
                setVoidError(null);
                setVoidingDonation(null);
              }}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="void-donation-receipt-form"
              disabled={voidSubmitting}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-crimson-deep disabled:opacity-60"
            >
              {voidSubmitting ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Voiding...</span>
                </>
              ) : (
                "Confirm Void"
              )}
            </button>
          </>
        }
      >
        <form
          id="void-donation-receipt-form"
          onSubmit={submitVoidReceipt}
          noValidate
          className="space-y-4 text-sm"
        >
          <FormField
            id="void-reason"
            label="Mandatory Void Reason"
            required
            hint="Minimum 5 characters."
            charCount={{ current: voidReason.length, max: 500 }}
            error={voidFieldErrors.reason}
          >
            <Textarea
              id="void-reason"
              required
              minLength={5}
              maxLength={500}
              rows={3}
              value={voidReason}
              onChange={(e) => {
                setVoidReason(e.target.value);
                setVoidFieldErrors((prev) => omitFieldError(prev, "reason"));
              }}
              invalid={Boolean(voidFieldErrors.reason)}
              aria-describedby={getFieldDescribedBy(
                "void-reason",
                voidFieldErrors.reason,
                "Minimum 5 characters."
              )}
            />
          </FormField>

          {voidError && <FormAlert tone="error">{voidError}</FormAlert>}
        </form>
      </FormModal>

      <FormModal
        open={editingPledge !== null}
        title={
          editingPledge
            ? `Edit Recurring Pledge (${editingPledge.trackingCode})`
            : "Edit Recurring Pledge"
        }
        onClose={() => {
          setEditPledgeFieldErrors({});
          setEditPledgeError(null);
          setEditingPledge(null);
        }}
        busy={editPledgeSubmitting}
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={editPledgeSubmitting}
              onClick={() => {
                setEditPledgeFieldErrors({});
                setEditPledgeError(null);
                setEditingPledge(null);
              }}
              className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-pledge-form"
              disabled={editPledgeSubmitting}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
            >
              {editPledgeSubmitting ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Pledge"
              )}
            </button>
          </>
        }
      >
        <form
          id="edit-pledge-form"
          onSubmit={submitEditPledge}
          noValidate
          className="space-y-4 text-sm"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-pledge-donor"
              label="Donor Name"
              required
              error={editPledgeFieldErrors.donorName}
            >
              <Input
                id="edit-pledge-donor"
                type="text"
                required
                maxLength={160}
                value={editPledgeDonorName}
                onChange={(e) => {
                  setEditPledgeDonorName(e.target.value);
                  setEditPledgeFieldErrors((prev) => omitFieldError(prev, "donorName"));
                }}
                invalid={Boolean(editPledgeFieldErrors.donorName)}
                aria-describedby={getFieldDescribedBy(
                  "edit-pledge-donor",
                  editPledgeFieldErrors.donorName
                )}
              />
            </FormField>

            <FormField
              id="edit-pledge-fund"
              label="Fund"
              error={editPledgeFieldErrors.fundId}
            >
              <Select
                id="edit-pledge-fund"
                value={editPledgeFundId}
                onChange={(e) => {
                  setEditPledgeFundId(e.target.value);
                  setEditPledgeFieldErrors((prev) => omitFieldError(prev, "fundId"));
                }}
                invalid={Boolean(editPledgeFieldErrors.fundId)}
                aria-describedby={getFieldDescribedBy(
                  "edit-pledge-fund",
                  editPledgeFieldErrors.fundId
                )}
              >
                {editingPledge &&
                  funds
                    .filter((f) => f.isActive || f.id === editingPledge.fundId)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.code}){f.isActive ? "" : " — Inactive"}
                      </option>
                    ))}
              </Select>
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField
              id="edit-pledge-amount"
              label="Amount (PHP)"
              required
              error={editPledgeFieldErrors.amountCentavos}
            >
              <Input
                id="edit-pledge-amount"
                type="number"
                min="0.01"
                max={1_000_000_000}
                step="0.01"
                required
                leftAdornment="₱"
                hideNumberSpinners
                value={editPledgeAmountPesos}
                onChange={(e) => {
                  setEditPledgeAmountPesos(e.target.value);
                  setEditPledgeFieldErrors((prev) => omitFieldError(prev, "amountCentavos"));
                }}
                invalid={Boolean(editPledgeFieldErrors.amountCentavos)}
                aria-describedby={getFieldDescribedBy(
                  "edit-pledge-amount",
                  editPledgeFieldErrors.amountCentavos
                )}
                className="tabular-nums"
              />
            </FormField>

            <FormField id="edit-pledge-frequency" label="Frequency">
              <Select
                id="edit-pledge-frequency"
                value={editPledgeFrequency}
                onChange={(e) => setEditPledgeFrequency(e.target.value as PledgeFrequency)}
              >
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
              </Select>
            </FormField>

            <FormField id="edit-pledge-status" label="Status">
              <Select
                id="edit-pledge-status"
                value={editPledgeStatus}
                onChange={(e) => setEditPledgeStatus(e.target.value as PledgeStatus)}
              >
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </Select>
            </FormField>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-pledge-start"
              label="Start Date"
              required
              error={editPledgeFieldErrors.startDate}
            >
              <Input
                id="edit-pledge-start"
                type="date"
                required
                value={editPledgeStartDate}
                onChange={(e) => {
                  setEditPledgeStartDate(e.target.value);
                  setEditPledgeFieldErrors((prev) => omitFieldError(prev, "startDate"));
                }}
                invalid={Boolean(editPledgeFieldErrors.startDate)}
                aria-describedby={getFieldDescribedBy(
                  "edit-pledge-start",
                  editPledgeFieldErrors.startDate
                )}
              />
            </FormField>

            <FormField
              id="edit-pledge-end"
              label="End Date"
              optionalLabel="optional"
              error={editPledgeFieldErrors.endDate}
            >
              <Input
                id="edit-pledge-end"
                type="date"
                min={editPledgeStartDate || undefined}
                value={editPledgeEndDate}
                onChange={(e) => {
                  setEditPledgeEndDate(e.target.value);
                  setEditPledgeFieldErrors((prev) => omitFieldError(prev, "endDate"));
                }}
                invalid={Boolean(editPledgeFieldErrors.endDate)}
                aria-describedby={getFieldDescribedBy(
                  "edit-pledge-end",
                  editPledgeFieldErrors.endDate
                )}
              />
            </FormField>
          </div>

          {editPledgeError && <FormAlert tone="error">{editPledgeError}</FormAlert>}
        </form>
      </FormModal>

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmCopy.title}
        description={confirmCopy.description}
        confirmLabel={confirmCopy.confirmLabel}
        tone={confirmCopy.tone}
        busy={confirmBusy}
        error={confirmError}
        onConfirm={executeConfirm}
        onCancel={() => {
          if (!confirmBusy) {
            setConfirmError(null);
            setConfirmState(null);
          }
        }}
      />
    </div>
  );
}
