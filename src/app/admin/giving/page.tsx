"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
import { toPhtDateString } from "@/lib/time";

type StaffRole =
  | "SUPER_ADMIN"
  | "PARISH_PRIEST"
  | "SECRETARY_STAFF"
  | "TREASURER_FINANCE"
  | "MINISTRY_LEAD";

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

interface CurrentUser {
  id: string;
  role: StaffRole;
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

export default function AdminGivingPage() {
  const router = useRouter();
  const toast = useToast();
  const sessionUser = useAdminSession();
  const editFundTitleId = useId();
  const rejectTitleId = useId();
  const voidTitleId = useId();
  const editPledgeTitleId = useId();
  const proofInputRef = useRef<HTMLInputElement | null>(null);
  const initialCached = getCached<GivingCacheData>(GIVING_CACHE_KEY);

  const currentUser: CurrentUser | null = sessionUser
    ? { id: sessionUser.id, role: sessionUser.role }
    : null;
  const [funds, setFunds] = useState<Fund[]>(() => initialCached?.funds ?? []);
  const [donations, setDonations] = useState<DonationRow[]>(
    () => initialCached?.donations ?? []
  );
  const [pledges, setPledges] = useState<PledgeRow[]>(() => initialCached?.pledges ?? []);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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

  // Parish Fund create form state
  const [newFundCode, setNewFundCode] = useState("");
  const [newFundName, setNewFundName] = useState("");
  const [newFundDesc, setNewFundDesc] = useState("");
  const [newFundGoalPhp, setNewFundGoalPhp] = useState("");
  const [fundSubmitting, setFundSubmitting] = useState(false);
  const [fundError, setFundError] = useState<string | null>(null);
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

  // Reject Bank Transfer modal state
  const [rejectingDonation, setRejectingDonation] = useState<DonationRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Void OR modal state
  const [voidingDonation, setVoidingDonation] = useState<DonationRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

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
  const [pledgeError, setPledgeError] = useState<string | null>(null);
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

  // Shared ConfirmDialog state
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);

  const activeFunds = useMemo(() => funds.filter((f) => f.isActive), [funds]);

  const loadData = useCallback(async () => {
    setLoadError(null);
    if (getCached<GivingCacheData>(GIVING_CACHE_KEY)) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [fRes, dRes, pRes] = await Promise.all([
        fetch("/api/admin/funds"),
        fetch("/api/admin/donations"),
        fetch("/api/admin/pledges"),
      ]);

      if ([fRes, dRes, pRes].some((r) => r.status === 401)) {
        router.replace("/admin/login");
        return;
      }

      if (!fRes.ok || !dRes.ok) {
        const failed = !fRes.ok ? fRes : dRes;
        const errJson = (await failed.json().catch(() => ({}))) as { error?: string };
        setLoadError(errJson.error ?? "Unable to load giving records.");
        return;
      }

      const fJson = (await fRes.json()) as { funds: Fund[] };
      const nextFunds = fJson.funds ?? [];
      setFunds(nextFunds);

      const nextActive = nextFunds.filter((f) => f.isActive);
      setFundId((prev) =>
        prev && nextActive.some((f) => f.id === prev) ? prev : (nextActive[0]?.id ?? "")
      );
      setPledgeFundId((prev) =>
        prev && nextActive.some((f) => f.id === prev) ? prev : (nextActive[0]?.id ?? "")
      );

      const dJson = (await dRes.json()) as { donations: DonationRow[] };
      const nextDonations = dJson.donations ?? [];
      setDonations(nextDonations);

      let nextPledges = getCached<GivingCacheData>(GIVING_CACHE_KEY)?.pledges ?? [];
      if (pRes.ok) {
        const pJson = (await pRes.json()) as { pledges: PledgeRow[] };
        nextPledges = pJson.pledges ?? [];
        setPledges(nextPledges);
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
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editingFund && !editFundSubmitting) setEditingFund(null);
      if (rejectingDonation && !rejectSubmitting) setRejectingDonation(null);
      if (voidingDonation && !voidSubmitting) setVoidingDonation(null);
      if (editingPledge && !editPledgeSubmitting) setEditingPledge(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    editingFund,
    editFundSubmitting,
    rejectingDonation,
    rejectSubmitting,
    voidingDonation,
    voidSubmitting,
    editingPledge,
    editPledgeSubmitting,
  ]);

  async function recordWalkIn(e: React.FormEvent) {
    e.preventDefault();
    if (walkInSubmitting) return;
    setWalkInError(null);
    setReceiptUrl(null);
    setOrNumber(null);

    const centavos = Math.round(Number(amountPesos) * 100);
    if (!Number.isFinite(centavos) || centavos <= 0) {
      setWalkInError("Please enter a valid positive donation amount.");
      return;
    }

    setWalkInSubmitting(true);
    try {
      let res: Response;
      if (walkInProof) {
        const fd = new FormData();
        fd.append("fundId", fundId);
        fd.append("donorName", donorName);
        if (donorEmail.trim()) fd.append("donorEmail", donorEmail.trim());
        fd.append("amountCentavos", String(centavos));
        if (notes.trim()) fd.append("notes", notes.trim());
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
            donorName,
            donorEmail: donorEmail.trim() || null,
            amountCentavos: centavos,
            notes: notes.trim() || null,
          }),
        });
      }

      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        officialReceipt?: { orNumber: string };
        receiptPdfUrl?: string;
        error?: string;
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to record walk-in donation.";
        setWalkInError(msg);
        toast.error(msg);
        return;
      }

      setOrNumber(data.officialReceipt?.orNumber ?? null);
      setReceiptUrl(data.receiptPdfUrl ?? null);
      toast.success(
        `Walk-in donation recorded${data.officialReceipt?.orNumber ? ` (${data.officialReceipt.orNumber})` : ""}.`
      );
      setDonorName("");
      setDonorEmail("");
      setAmountPesos("");
      setNotes("");
      setWalkInProof(null);
      if (proofInputRef.current) proofInputRef.current.value = "";
      await loadData();
    } catch {
      const msg = "Network error while recording walk-in donation.";
      setWalkInError(msg);
      toast.error(msg);
    } finally {
      setWalkInSubmitting(false);
    }
  }

  async function createFund(e: React.FormEvent) {
    e.preventDefault();
    if (fundSubmitting) return;
    setFundError(null);
    setFundSuccess(null);

    let goalCentavos: number | null = null;
    if (newFundGoalPhp.trim()) {
      const parsed = Math.round(Number(newFundGoalPhp.trim()) * 100);
      if (!Number.isFinite(parsed) || parsed < 100) {
        setFundError("Target goal must be at least PHP 1.00, or leave blank for an ongoing fund.");
        return;
      }
      goalCentavos = parsed;
    }

    setFundSubmitting(true);

    try {
      const res = await fetch("/api/admin/funds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newFundCode,
          name: newFundName,
          description: newFundDesc.trim() || null,
          goalCentavos,
        }),
      });

      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to create parish fund.";
        setFundError(msg);
        toast.error(msg);
        return;
      }

      setNewFundCode("");
      setNewFundName("");
      setNewFundDesc("");
      setNewFundGoalPhp("");
      setFundSuccess("Parish fund created.");
      toast.success("Parish fund created.");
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
    setEditFundGoalPhp(fund.goalCentavos ? String(fund.goalCentavos / 100) : "");
    setEditFundPublic(fund.isPublicGivingEnabled);
    setEditFundActive(fund.isActive);
    setEditFundError(null);
  }

  async function submitEditFund(e: React.FormEvent) {
    e.preventDefault();
    if (!editingFund || editFundSubmitting) return;
    setEditFundError(null);

    let goalCentavos: number | null = null;
    if (editFundGoalPhp.trim()) {
      const parsed = Math.round(Number(editFundGoalPhp.trim()) * 100);
      if (!Number.isFinite(parsed) || parsed < 100) {
        setEditFundError("Target goal must be at least PHP 1.00, or leave blank for an ongoing fund.");
        return;
      }
      goalCentavos = parsed;
    }

    setEditFundSubmitting(true);

    try {
      const res = await fetch(`/api/admin/funds/${editingFund.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editFundName,
          description: editFundDesc.trim() || null,
          goalCentavos,
          isPublicGivingEnabled: editFundPublic,
          isActive: editFundActive,
        }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update fund.";
        setEditFundError(msg);
        toast.error(msg);
        return;
      }
      setEditingFund(null);
      setFundSuccess("Parish fund updated.");
      toast.success("Parish fund updated.");
      await loadData();
    } catch {
      const msg = "Network error while updating fund.";
      setEditFundError(msg);
      toast.error(msg);
    } finally {
      setEditFundSubmitting(false);
    }
  }

  async function submitRejectDonation(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectingDonation || rejectSubmitting) return;
    setRejectError(null);
    if (rejectReason.trim().length < 3) {
      setRejectError("Rejection reason must be at least 3 characters.");
      return;
    }
    setRejectSubmitting(true);
    try {
      const res = await fetch(`/api/admin/donations/${rejectingDonation.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "REJECTED", reason: rejectReason.trim() }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to reject bank transfer.";
        setRejectError(msg);
        toast.error(msg);
        return;
      }
      const code = rejectingDonation.trackingCode;
      setRejectingDonation(null);
      setRejectReason("");
      const msg = `Rejected bank transfer ${code}.`;
      setQueueMessage(msg);
      toast.success(msg);
      await loadData();
    } catch {
      const msg = "Network error while rejecting bank transfer.";
      setRejectError(msg);
      toast.error(msg);
    } finally {
      setRejectSubmitting(false);
    }
  }

  async function submitVoidReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!voidingDonation?.receiptId || voidSubmitting) return;
    setVoidError(null);
    if (voidReason.trim().length < 5) {
      setVoidError("Void reason must be at least 5 characters.");
      return;
    }
    setVoidSubmitting(true);
    try {
      const res = await fetch(`/api/admin/receipts/${voidingDonation.receiptId}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to void Official Receipt.";
        setVoidError(msg);
        toast.error(msg);
        return;
      }
      const orNum = voidingDonation.orNumber ?? voidingDonation.trackingCode;
      setVoidingDonation(null);
      setVoidReason("");
      const msg = `Voided Official Receipt ${orNum}.`;
      setQueueMessage(msg);
      toast.success(msg);
      await loadData();
    } catch {
      const msg = "Network error while voiding Official Receipt.";
      setVoidError(msg);
      toast.error(msg);
    } finally {
      setVoidSubmitting(false);
    }
  }

  async function createPledge(e: React.FormEvent) {
    e.preventDefault();
    if (pledgeSubmitting) return;
    setPledgeError(null);
    setPledgeSuccess(null);

    const centavos = Math.round(Number(pledgeAmountPesos) * 100);
    if (!Number.isFinite(centavos) || centavos <= 0) {
      setPledgeError("Please enter a valid positive pledge amount.");
      return;
    }

    setPledgeSubmitting(true);
    try {
      const res = await fetch("/api/admin/pledges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundId: pledgeFundId,
          donorName: pledgeDonorName,
          donorEmail: pledgeDonorEmail.trim() || null,
          amountCentavos: centavos,
          frequency: pledgeFrequency,
          startDate: pledgeStartDate,
        }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to create pledge.";
        setPledgeError(msg);
        toast.error(msg);
        return;
      }
      setPledgeDonorName("");
      setPledgeDonorEmail("");
      setPledgeAmountPesos("");
      setPledgeSuccess("Recurring pledge created.");
      toast.success("Recurring pledge created.");
      await loadData();
    } catch {
      const msg = "Network error while creating pledge.";
      setPledgeError(msg);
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
  }

  async function submitEditPledge(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPledge || editPledgeSubmitting) return;
    setEditPledgeError(null);

    const centavos = Math.round(Number(editPledgeAmountPesos) * 100);
    if (!Number.isFinite(centavos) || centavos <= 0) {
      setEditPledgeError("Please enter a valid positive amount.");
      return;
    }

    setEditPledgeSubmitting(true);
    try {
      const res = await fetch(`/api/admin/pledges/${editingPledge.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          donorName: editPledgeDonorName,
          fundId: editPledgeFundId,
          amountCentavos: centavos,
          frequency: editPledgeFrequency,
          status: editPledgeStatus,
          startDate: editPledgeStartDate,
          endDate: editPledgeEndDate.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update pledge.";
        setEditPledgeError(msg);
        toast.error(msg);
        return;
      }
      setEditingPledge(null);
      setPledgeSuccess("Recurring pledge updated.");
      toast.success("Recurring pledge updated.");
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
        router.replace("/admin/login");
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
      await loadData();
    } catch {
      const msg = "Network error while executing action.";
      setConfirmError(msg);
      toast.error(msg);
    } finally {
      setConfirmBusy(false);
    }
  }

  const role = currentUser?.role;
  const canWalkIn =
    !role || role === "SUPER_ADMIN" || role === "SECRETARY_STAFF" || role === "TREASURER_FINANCE";
  const canVerify =
    !role || role === "SUPER_ADMIN" || role === "SECRETARY_STAFF" || role === "TREASURER_FINANCE";
  const canManageFunds =
    !role || role === "SUPER_ADMIN" || role === "TREASURER_FINANCE";
  const canVoid =
    !role || role === "SUPER_ADMIN" || role === "PARISH_PRIEST" || role === "TREASURER_FINANCE";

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

  return (
    <div className="space-y-6">
      {loadError && (
        <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
          {loadError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Walk-In Cash Donation & Instant Official Receipt"
          subtitle="Issues an immediate gapless LOC- or WEB- PDF Official Receipt (works offline)."
        >
          {canWalkIn ? (
            <form onSubmit={recordWalkIn} className="space-y-4 text-sm">
              <div>
                <label htmlFor="walkin-fund" className="block text-xs font-semibold text-ink-secondary">
                  Fund
                </label>
                <select
                  id="walkin-fund"
                  value={fundId}
                  onChange={(e) => setFundId(e.target.value)}
                  required
                  className="mt-1.5 w-full rounded-xl border px-3.5 py-2.5"
                >
                  {activeFunds.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="walkin-donor" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                    Donor Full Name
                  </label>
                  <input
                    id="walkin-donor"
                    type="text"
                    required
                    placeholder="Donor Full Name"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="walkin-amount" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                    Amount (PHP)
                  </label>
                  <input
                    id="walkin-amount"
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    placeholder="Amount (PHP)"
                    value={amountPesos}
                    onChange={(e) => setAmountPesos(e.target.value)}
                    className="tabular-nums w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="walkin-email" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                    Email (optional)
                  </label>
                  <input
                    id="walkin-email"
                    type="email"
                    placeholder="Email (optional)"
                    value={donorEmail}
                    onChange={(e) => setDonorEmail(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="walkin-notes" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                    Notes (optional)
                  </label>
                  <input
                    id="walkin-notes"
                    type="text"
                    placeholder="Notes (optional)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="walkin-proof" className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  Supporting Document / Slip (optional: JPEG, PNG, WebP, PDF)
                </label>
                <input
                  id="walkin-proof"
                  ref={proofInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setWalkInProof(e.target.files?.[0] ?? null)}
                  className="block w-full rounded-xl border border-chiseled bg-paper px-3 py-2 text-xs text-ink"
                />
              </div>

              {walkInError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2 text-xs text-crimson-deep">
                  {walkInError}
                </p>
              )}
              {receiptUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-olive/25 bg-olive-wash p-3.5 text-olive">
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
              )}
              <button
                type="submit"
                disabled={walkInSubmitting || activeFunds.length === 0}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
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
            <form onSubmit={createFund} className="mb-4 space-y-3 text-sm">
              <div className="flex flex-wrap gap-2">
                <div className="w-32">
                  <label htmlFor="fund-code" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Code
                  </label>
                  <input
                    id="fund-code"
                    type="text"
                    required
                    minLength={2}
                    placeholder="Code (YOUTH)"
                    value={newFundCode}
                    onChange={(e) => setNewFundCode(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
                <div className="min-w-40 flex-1">
                  <label htmlFor="fund-name" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Fund Name
                  </label>
                  <input
                    id="fund-name"
                    type="text"
                    required
                    minLength={2}
                    placeholder="Fund Name"
                    value={newFundName}
                    onChange={(e) => setNewFundName(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-44 flex-1">
                  <label htmlFor="fund-desc" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Description (optional)
                  </label>
                  <input
                    id="fund-desc"
                    type="text"
                    placeholder="Description (optional)"
                    value={newFundDesc}
                    onChange={(e) => setNewFundDesc(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
                <div className="w-44">
                  <label htmlFor="fund-goal" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Target Goal (PHP)
                  </label>
                  <input
                    id="fund-goal"
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="Goal PHP (optional)"
                    value={newFundGoalPhp}
                    onChange={(e) => setNewFundGoalPhp(e.target.value)}
                    className="tabular-nums w-full rounded-xl border px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={fundSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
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
              {fundError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2 text-xs text-crimson-deep">
                  {fundError}
                </p>
              )}
              {fundSuccess && (
                <p role="status" className="rounded-xl border border-olive/25 bg-olive-wash px-3.5 py-2 text-xs font-medium text-olive">
                  {fundSuccess}
                </p>
              )}
            </form>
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

      <Card
        title="Recent Donations & Bank Proof Verification Queue"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {queueMessage && (
          <p role="status" className="mb-4 rounded-xl border border-olive/25 bg-olive-wash px-3.5 py-2 text-xs font-medium text-olive">
            {queueMessage}
          </p>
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

      <Card
        eyebrow="Sustaining Stewardship"
        title="Recurring Pledges"
        subtitle="Record parishioner pledge commitments, adjust schedules, or pause/cancel pledges."
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {canWalkIn && (
          <form onSubmit={createPledge} className="mb-6 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label htmlFor="pledge-fund" className="mb-1 block text-xs font-semibold text-ink-secondary">
                Pledge Fund
              </label>
              <select
                id="pledge-fund"
                value={pledgeFundId}
                onChange={(e) => setPledgeFundId(e.target.value)}
                required
                className="w-full rounded-xl border px-3 py-2"
              >
                {activeFunds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pledge-donor" className="mb-1 block text-xs font-semibold text-ink-secondary">
                Pledge Donor Name
              </label>
              <input
                id="pledge-donor"
                type="text"
                required
                placeholder="Pledge Donor Name"
                value={pledgeDonorName}
                onChange={(e) => setPledgeDonorName(e.target.value)}
                className="w-full rounded-xl border px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="pledge-amount" className="mb-1 block text-xs font-semibold text-ink-secondary">
                Pledge Amount (PHP)
              </label>
              <input
                id="pledge-amount"
                type="number"
                min="1"
                step="0.01"
                required
                placeholder="Recurring PHP (e.g. 500)"
                value={pledgeAmountPesos}
                onChange={(e) => setPledgeAmountPesos(e.target.value)}
                className="tabular-nums w-full rounded-xl border px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="pledge-frequency" className="mb-1 block text-xs font-semibold text-ink-secondary">
                Frequency
              </label>
              <select
                id="pledge-frequency"
                value={pledgeFrequency}
                onChange={(e) => setPledgeFrequency(e.target.value as PledgeFrequency)}
                className="w-full rounded-xl border px-3 py-2"
              >
                <option value="WEEKLY">WEEKLY</option>
                <option value="MONTHLY">MONTHLY</option>
                <option value="QUARTERLY">QUARTERLY</option>
                <option value="ANNUAL">ANNUAL</option>
              </select>
            </div>
            <div>
              <label htmlFor="pledge-start" className="mb-1 block text-xs font-semibold text-ink-secondary">
                Start Date (PHT)
              </label>
              <input
                id="pledge-start"
                type="date"
                required
                value={pledgeStartDate}
                onChange={(e) => setPledgeStartDate(e.target.value)}
                className="w-full rounded-xl border px-3 py-2"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={pledgeSubmitting || activeFunds.length === 0}
                className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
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

        {pledgeError && (
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2 text-xs text-crimson-deep">
            {pledgeError}
          </p>
        )}
        {pledgeSuccess && (
          <p role="status" className="mb-4 rounded-xl border border-olive/25 bg-olive-wash px-3.5 py-2 text-xs font-medium text-olive">
            {pledgeSuccess}
          </p>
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

      {editingFund && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editFundSubmitting) setEditingFund(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={editFundTitleId}
            className="w-full max-w-md rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={editFundTitleId} className="font-serif text-xl font-normal text-ink">
              Edit Parish Fund ({editingFund.code})
            </h2>
            <form onSubmit={submitEditFund} className="mt-4 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-fund-name" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Fund Name
                </label>
                <input
                  id="edit-fund-name"
                  type="text"
                  required
                  minLength={2}
                  value={editFundName}
                  onChange={(e) => setEditFundName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-fund-desc" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Description
                </label>
                <textarea
                  id="edit-fund-desc"
                  rows={2}
                  value={editFundDesc}
                  onChange={(e) => setEditFundDesc(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-fund-goal" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Target Goal (PHP, optional)
                </label>
                <input
                  id="edit-fund-goal"
                  type="number"
                  min="1"
                  step="0.01"
                  placeholder="Leave blank for ongoing fund"
                  value={editFundGoalPhp}
                  onChange={(e) => setEditFundGoalPhp(e.target.value)}
                  className="tabular-nums w-full rounded-xl border px-3.5 py-2"
                />
                <p className="mt-1 text-[11px] text-muted-stone">
                  Leave blank for ongoing funds with no fixed target goal.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <input
                  id="edit-fund-public"
                  type="checkbox"
                  checked={editFundPublic}
                  onChange={(e) => setEditFundPublic(e.target.checked)}
                />
                <label htmlFor="edit-fund-public" className="text-xs font-medium text-ink">
                  Allow on public giving page
                </label>
              </div>
              <div>
                <label htmlFor="edit-fund-status" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Status
                </label>
                <select
                  id="edit-fund-status"
                  value={editFundActive ? "ACTIVE" : "INACTIVE"}
                  onChange={(e) => setEditFundActive(e.target.value === "ACTIVE")}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
              {editFundError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                  {editFundError}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editFundSubmitting}
                  onClick={() => setEditingFund(null)}
                  className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editFundSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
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
              </div>
            </form>
          </div>
        </div>
      )}

      {rejectingDonation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!rejectSubmitting) setRejectingDonation(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={rejectTitleId}
            className="w-full max-w-md rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={rejectTitleId} className="font-serif text-xl font-normal text-ink">
              Reject Bank Transfer
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              Rejecting {rejectingDonation.trackingCode} from {rejectingDonation.donorName} (PHP{" "}
              {(rejectingDonation.amountCentavos / 100).toFixed(2)}) will notify the donor.
            </p>
            <form onSubmit={submitRejectDonation} className="mt-4 space-y-4 text-sm">
              <div>
                <label htmlFor="reject-reason" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Rejection Reason (min 3 characters)
                </label>
                <textarea
                  id="reject-reason"
                  required
                  minLength={3}
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              {rejectError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                  {rejectError}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="button"
                  disabled={rejectSubmitting}
                  onClick={() => setRejectingDonation(null)}
                  className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rejectSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-crimson-deep"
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
              </div>
            </form>
          </div>
        </div>
      )}

      {voidingDonation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!voidSubmitting) setVoidingDonation(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={voidTitleId}
            className="w-full max-w-md rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={voidTitleId} className="font-serif text-xl font-normal text-ink">
              Void Official Receipt ({voidingDonation.orNumber})
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              Voiding {voidingDonation.orNumber} for {voidingDonation.donorName} (PHP{" "}
              {(voidingDonation.amountCentavos / 100).toFixed(2)}) permanently marks the receipt and
              donation as voided and posts an append-only void reversal to the ledger.
            </p>
            <form onSubmit={submitVoidReceipt} className="mt-4 space-y-4 text-sm">
              <div>
                <label htmlFor="void-reason" className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Mandatory Void Reason (min 5 characters)
                </label>
                <textarea
                  id="void-reason"
                  required
                  minLength={5}
                  rows={3}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              {voidError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                  {voidError}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="button"
                  disabled={voidSubmitting}
                  onClick={() => setVoidingDonation(null)}
                  className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={voidSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-crimson-deep"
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
              </div>
            </form>
          </div>
        </div>
      )}

      {editingPledge && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editPledgeSubmitting) setEditingPledge(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={editPledgeTitleId}
            className="w-full max-w-lg rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={editPledgeTitleId} className="font-serif text-xl font-normal text-ink">
              Edit Recurring Pledge ({editingPledge.trackingCode})
            </h2>
            <form onSubmit={submitEditPledge} className="mt-4 space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-pledge-donor" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Donor Name
                  </label>
                  <input
                    id="edit-pledge-donor"
                    type="text"
                    required
                    value={editPledgeDonorName}
                    onChange={(e) => setEditPledgeDonorName(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="edit-pledge-fund" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Fund
                  </label>
                  <select
                    id="edit-pledge-fund"
                    value={editPledgeFundId}
                    onChange={(e) => setEditPledgeFundId(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  >
                    {funds.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="edit-pledge-amount" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Amount (PHP)
                  </label>
                  <input
                    id="edit-pledge-amount"
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={editPledgeAmountPesos}
                    onChange={(e) => setEditPledgeAmountPesos(e.target.value)}
                    className="tabular-nums w-full rounded-xl border px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="edit-pledge-frequency" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Frequency
                  </label>
                  <select
                    id="edit-pledge-frequency"
                    value={editPledgeFrequency}
                    onChange={(e) => setEditPledgeFrequency(e.target.value as PledgeFrequency)}
                    className="w-full rounded-xl border px-3 py-2"
                  >
                    <option value="WEEKLY">WEEKLY</option>
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="QUARTERLY">QUARTERLY</option>
                    <option value="ANNUAL">ANNUAL</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-pledge-status" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Status
                  </label>
                  <select
                    id="edit-pledge-status"
                    value={editPledgeStatus}
                    onChange={(e) => setEditPledgeStatus(e.target.value as PledgeStatus)}
                    className="w-full rounded-xl border px-3 py-2"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="PAUSED">PAUSED</option>
                    <option value="COMPLETED">COMPLETED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-pledge-start" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    Start Date
                  </label>
                  <input
                    id="edit-pledge-start"
                    type="date"
                    required
                    value={editPledgeStartDate}
                    onChange={(e) => setEditPledgeStartDate(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="edit-pledge-end" className="mb-1 block text-xs font-semibold text-ink-secondary">
                    End Date (optional)
                  </label>
                  <input
                    id="edit-pledge-end"
                    type="date"
                    value={editPledgeEndDate}
                    onChange={(e) => setEditPledgeEndDate(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2"
                  />
                </div>
              </div>
              {editPledgeError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
                  {editPledgeError}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editPledgeSubmitting}
                  onClick={() => setEditingPledge(null)}
                  className="whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editPledgeSubmitting}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover"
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
              </div>
            </form>
          </div>
        </div>
      )}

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
