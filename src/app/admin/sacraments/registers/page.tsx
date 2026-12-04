"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  FormAlert,
  FormField,
  FormModal,
  getFieldDescribedBy,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { redirectToAdminLogin } from "@/lib/admin-auth-client";
import { hasCapability } from "@/lib/auth/capabilities";
import { getCached, invalidateCache, setCached } from "@/lib/client-cache";
import {
  FieldErrors,
  focusFirstInvalidField,
  isValidIsoDate,
  omitFieldError,
  parseApiFormError,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";

interface RegisterRow {
  id: string;
  sacramentType: string;
  bookNumber: string;
  pageNumber: string;
  lineNumber: string;
  sacramentDate: string;
  subjectFullName: string;
  secondaryFullName: string | null;
  celebrantName: string;
}

interface CertRow {
  cert: {
    id: string;
    certificateNumber: string;
    purpose: string;
    status: string;
    revokedReason: string | null;
  };
  subjectFullName: string;
  sacramentType: string;
}

interface RegistersCacheData {
  registers: RegisterRow[];
  certs: CertRow[];
  canRevokeCert: boolean;
}

const REGISTERS_CACHE_KEY = "admin:registers";

export default function AdminRegistersPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canRead = sessionUser
    ? hasCapability(sessionUser.role, "sacraments:register_cert")
    : false;
  const canRevokeCap = sessionUser
    ? hasCapability(sessionUser.role, "sacraments:revoke_cert")
    : false;
  const initialCached = canRead ? getCached<RegistersCacheData>(REGISTERS_CACHE_KEY) : undefined;

  const [registers, setRegisters] = useState<RegisterRow[]>(
    () => initialCached?.registers ?? []
  );
  const [certs, setCerts] = useState<CertRow[]>(() => initialCached?.certs ?? []);
  const [canRevokeCert, setCanRevokeCert] = useState(
    () => initialCached?.canRevokeCert ?? canRevokeCap
  );
  const [loading, setLoading] = useState(canRead && !initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);

  // Create form state
  const [sacramentType, setSacramentType] = useState("BAPTISM");
  const [bookNumber, setBookNumber] = useState("1");
  const [pageNumber, setPageNumber] = useState("1");
  const [lineNumber, setLineNumber] = useState("1");
  const [sacramentDate, setSacramentDate] = useState(() => todayPhtDateString());
  const [subjectFullName, setSubjectFullName] = useState("");
  const [secondaryFullName, setSecondaryFullName] = useState("");
  const [celebrantName, setCelebrantName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createFieldErrors, setCreateFieldErrors] = useState<
    FieldErrors<
      | "bookNumber"
      | "pageNumber"
      | "lineNumber"
      | "sacramentDate"
      | "subjectFullName"
      | "secondaryFullName"
      | "celebrantName"
    >
  >({});

  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerNotice, setRegisterNotice] = useState<string | null>(null);
  const [certError, setCertError] = useState<string | null>(null);
  const [certNotice, setCertNotice] = useState<string | null>(null);
  const [certPdfUrl, setCertPdfUrl] = useState<string | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");

  // Edit Register modal state
  const [editingReg, setEditingReg] = useState<RegisterRow | null>(null);
  const [editType, setEditType] = useState("BAPTISM");
  const [editBook, setEditBook] = useState("");
  const [editPage, setEditPage] = useState("");
  const [editLine, setEditLine] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editSecondary, setEditSecondary] = useState("");
  const [editCelebrant, setEditCelebrant] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<
    FieldErrors<
      | "bookNumber"
      | "pageNumber"
      | "lineNumber"
      | "sacramentDate"
      | "subjectFullName"
      | "secondaryFullName"
      | "celebrantName"
    >
  >({});

  // Delete Register ConfirmDialog state
  const [deletingReg, setDeletingReg] = useState<RegisterRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Issue Certificate modal state
  const [issuingReg, setIssuingReg] = useState<RegisterRow | null>(null);
  const [issuePurpose, setIssuePurpose] = useState("For Reference Purposes");
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [issueFieldErrors, setIssueFieldErrors] = useState<FieldErrors<"purpose">>({});

  // Revoke Certificate modal state
  const [revokingCert, setRevokingCert] = useState<CertRow | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [revokeFieldErrors, setRevokeFieldErrors] = useState<FieldErrors<"reason">>({});

  const load = useCallback(
    async (query: string = activeQuery) => {
      if (!canRead) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const trimmed = query.trim();
      if (trimmed) {
        setSearching(true);
      } else if (getCached<RegistersCacheData>(REGISTERS_CACHE_KEY)) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const regUrl = trimmed
          ? `/api/admin/sacraments/registers?q=${encodeURIComponent(trimmed)}`
          : "/api/admin/sacraments/registers";
        const [rRes, cRes] = await Promise.all([
          fetch(regUrl),
          fetch("/api/admin/sacraments/certificates"),
        ]);
        if (rRes.status === 401 || cRes.status === 401) {
          redirectToAdminLogin();
          return;
        }
        if (!rRes.ok) {
          const errJson = (await rRes.json().catch(() => ({}))) as { error?: string };
          setRegisterError(errJson.error ?? "Failed to load sacramental registers");
          return;
        }
        if (!cRes.ok) {
          const errJson = (await cRes.json().catch(() => ({}))) as { error?: string };
          setCertError(errJson.error ?? "Failed to load issued certificates");
          return;
        }
        const rJson = (await rRes.json()) as { registers: RegisterRow[] };
        const cJson = (await cRes.json()) as {
          certificates: CertRow[];
          canRevokeCert?: boolean;
        };
        const payload: RegistersCacheData = {
          registers: rJson.registers,
          certs: cJson.certificates,
          canRevokeCert: Boolean(cJson.canRevokeCert ?? canRevokeCap),
        };
        if (!trimmed) {
          setCached(REGISTERS_CACHE_KEY, payload);
        }
        setRegisters(payload.registers);
        setCerts(payload.certs);
        setCanRevokeCert(payload.canRevokeCert);
      } catch {
        setRegisterError("Network error while loading sacramental registers");
      } finally {
        setLoading(false);
        setRefreshing(false);
        setSearching(false);
      }
    },
    [activeQuery, canRead, canRevokeCap]
  );

  useEffect(() => {
    void load(activeQuery);
  }, [load, activeQuery]);

  async function addRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (creating) return;
    setCreateError(null);
    setCreateNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      | "bookNumber"
      | "pageNumber"
      | "lineNumber"
      | "sacramentDate"
      | "subjectFullName"
      | "secondaryFullName"
      | "celebrantName"
    > = {};

    const trimmedBook = bookNumber.trim();
    const trimmedPage = pageNumber.trim();
    const trimmedLine = lineNumber.trim();
    const trimmedSubject = subjectFullName.trim();
    const trimmedSecondary = secondaryFullName.trim();
    const trimmedCelebrant = celebrantName.trim();

    if (trimmedBook.length < 1 || trimmedBook.length > 24) {
      errors.bookNumber = "Book number must be 1 to 24 characters.";
    }
    if (trimmedPage.length < 1 || trimmedPage.length > 24) {
      errors.pageNumber = "Page number must be 1 to 24 characters.";
    }
    if (trimmedLine.length < 1 || trimmedLine.length > 24) {
      errors.lineNumber = "Line number must be 1 to 24 characters.";
    }
    if (!isValidIsoDate(sacramentDate)) {
      errors.sacramentDate = "Enter a valid sacrament date.";
    }
    if (trimmedSubject.length < 2 || trimmedSubject.length > 120) {
      errors.subjectFullName = "Subject full name must be 2 to 120 characters.";
    }
    if (trimmedSecondary.length > 120) {
      errors.secondaryFullName = "Spouse or co-subject name cannot exceed 120 characters.";
    }
    if (trimmedCelebrant.length < 2 || trimmedCelebrant.length > 120) {
      errors.celebrantName = "Celebrant name must be 2 to 120 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setCreateFieldErrors(errors);
      setCreateError("Please review the highlighted sacramental register fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setCreateFieldErrors({});
    setCreating(true);
    try {
      const res = await fetch("/api/admin/sacraments/registers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sacramentType,
          bookNumber: trimmedBook,
          pageNumber: trimmedPage,
          lineNumber: trimmedLine,
          sacramentDate,
          subjectFullName: trimmedSubject,
          secondaryFullName: trimmedSecondary || null,
          celebrantName: trimmedCelebrant,
          canonicalData: {},
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          | "bookNumber"
          | "pageNumber"
          | "lineNumber"
          | "sacramentDate"
          | "subjectFullName"
          | "secondaryFullName"
          | "celebrantName"
        >(data, {
          fallback: "Failed to add register entry",
          fieldMap: {
            bookNumber: "bookNumber",
            pageNumber: "pageNumber",
            lineNumber: "lineNumber",
            sacramentDate: "sacramentDate",
            subjectFullName: "subjectFullName",
            secondaryFullName: "secondaryFullName",
            celebrantName: "celebrantName",
          },
        });
        setCreateFieldErrors(parsed.fieldErrors);
        setCreateError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setSubjectFullName("");
      setSecondaryFullName("");
      setCreateFieldErrors({});
      const msg = "Canonical sacramental register entry recorded.";
      setCreateNotice(msg);
      toast.success(msg);
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while saving register entry";
      setCreateError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(reg: RegisterRow) {
    setEditType(reg.sacramentType);
    setEditBook(reg.bookNumber);
    setEditPage(reg.pageNumber);
    setEditLine(reg.lineNumber);
    setEditDate(reg.sacramentDate);
    setEditSubject(reg.subjectFullName);
    setEditSecondary(reg.secondaryFullName ?? "");
    setEditCelebrant(reg.celebrantName);
    setEditError(null);
    setEditFieldErrors({});
    setEditingReg(reg);
  }

  async function submitEditRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingReg || editBusy) return;
    setEditError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      | "bookNumber"
      | "pageNumber"
      | "lineNumber"
      | "sacramentDate"
      | "subjectFullName"
      | "secondaryFullName"
      | "celebrantName"
    > = {};

    const trimmedBook = editBook.trim();
    const trimmedPage = editPage.trim();
    const trimmedLine = editLine.trim();
    const trimmedSubject = editSubject.trim();
    const trimmedSecondary = editSecondary.trim();
    const trimmedCelebrant = editCelebrant.trim();

    if (trimmedBook.length < 1 || trimmedBook.length > 24) {
      errors.bookNumber = "Book number must be 1 to 24 characters.";
    }
    if (trimmedPage.length < 1 || trimmedPage.length > 24) {
      errors.pageNumber = "Page number must be 1 to 24 characters.";
    }
    if (trimmedLine.length < 1 || trimmedLine.length > 24) {
      errors.lineNumber = "Line number must be 1 to 24 characters.";
    }
    if (!isValidIsoDate(editDate)) {
      errors.sacramentDate = "Enter a valid sacrament date.";
    }
    if (trimmedSubject.length < 2 || trimmedSubject.length > 120) {
      errors.subjectFullName = "Subject full name must be 2 to 120 characters.";
    }
    if (trimmedSecondary.length > 120) {
      errors.secondaryFullName = "Spouse or co-subject name cannot exceed 120 characters.";
    }
    if (trimmedCelebrant.length < 2 || trimmedCelebrant.length > 120) {
      errors.celebrantName = "Celebrant name must be 2 to 120 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setEditFieldErrors(errors);
      setEditError("Please review the highlighted sacramental register fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFieldErrors({});
    setEditBusy(true);
    try {
      const res = await fetch(`/api/admin/sacraments/registers/${editingReg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sacramentType: editType,
          bookNumber: trimmedBook,
          pageNumber: trimmedPage,
          lineNumber: trimmedLine,
          sacramentDate: editDate,
          subjectFullName: trimmedSubject,
          secondaryFullName: trimmedSecondary || null,
          celebrantName: trimmedCelebrant,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          | "bookNumber"
          | "pageNumber"
          | "lineNumber"
          | "sacramentDate"
          | "subjectFullName"
          | "secondaryFullName"
          | "celebrantName"
        >(data, {
          fallback: "Failed to update register entry",
          fieldMap: {
            bookNumber: "bookNumber",
            pageNumber: "pageNumber",
            lineNumber: "lineNumber",
            sacramentDate: "sacramentDate",
            subjectFullName: "subjectFullName",
            secondaryFullName: "secondaryFullName",
            celebrantName: "celebrantName",
          },
        });
        setEditFieldErrors(parsed.fieldErrors);
        setEditError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditingReg(null);
      setRegisterError(null);
      const msg = "Sacramental register entry updated.";
      setRegisterNotice(msg);
      toast.success(msg);
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while updating register entry";
      setEditError(msg);
      toast.error(msg);
    } finally {
      setEditBusy(false);
    }
  }

  async function executeDeleteRegister() {
    if (!deletingReg || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/admin/sacraments/registers/${deletingReg.id}`, {
        method: "DELETE",
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to delete register entry";
        setDeleteError(msg);
        toast.error(msg);
        return;
      }
      setDeletingReg(null);
      setRegisterError(null);
      const msg = "Sacramental register entry deleted.";
      setRegisterNotice(msg);
      toast.success(msg);
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while deleting register entry";
      setDeleteError(msg);
      toast.error(msg);
    } finally {
      setDeleteBusy(false);
    }
  }

  function openIssueModal(reg: RegisterRow) {
    setIssuePurpose("For Reference Purposes");
    setIssueError(null);
    setIssueFieldErrors({});
    setIssuingReg(reg);
  }

  async function submitIssueCert(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!issuingReg || issueBusy) return;
    setIssueError(null);

    const formEl = e.currentTarget;
    const trimmedPurpose = issuePurpose.trim();
    if (trimmedPurpose.length < 3 || trimmedPurpose.length > 160) {
      setIssueFieldErrors({ purpose: "Purpose must be 3 to 160 characters." });
      setIssueError("Purpose must be 3 to 160 characters.");
      focusFirstInvalidField(formEl);
      return;
    }

    setIssueFieldErrors({});
    setIssueBusy(true);
    try {
      const res = await fetch("/api/admin/sacraments/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registerId: issuingReg.id,
          purpose: trimmedPurpose,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
        certificate?: { certificateNumber: string };
        certificatePdfUrl?: string;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<"purpose">(data, {
          fallback: "Failed to issue certificate",
          fieldMap: { purpose: "purpose" },
        });
        setIssueFieldErrors(parsed.fieldErrors);
        setIssueError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setIssuingReg(null);
      setCertError(null);
      const msg = `Issued certificate ${data.certificate?.certificateNumber ?? ""}.`;
      setCertNotice(msg);
      setCertPdfUrl(data.certificatePdfUrl ?? null);
      toast.success(msg);
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while issuing certificate";
      setIssueError(msg);
      toast.error(msg);
    } finally {
      setIssueBusy(false);
    }
  }

  function openRevokeModal(cert: CertRow) {
    setRevokeReason("");
    setRevokeError(null);
    setRevokeFieldErrors({});
    setRevokingCert(cert);
  }

  async function submitRevokeCert(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!revokingCert || revokeBusy) return;
    setRevokeError(null);

    const formEl = e.currentTarget;
    const trimmedReason = revokeReason.trim();
    if (trimmedReason.length < 5 || trimmedReason.length > 500) {
      setRevokeFieldErrors({
        reason: "Revocation reason must be 5 to 500 characters.",
      });
      setRevokeError("Revocation reason must be 5 to 500 characters.");
      focusFirstInvalidField(formEl);
      return;
    }

    setRevokeFieldErrors({});
    setRevokeBusy(true);
    try {
      const res = await fetch(`/api/admin/sacraments/certificates/${revokingCert.cert.id}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: trimmedReason }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"reason">(data, {
          fallback: "Failed to revoke certificate",
          fieldMap: { reason: "reason" },
        });
        setRevokeFieldErrors(parsed.fieldErrors);
        setRevokeError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      const num = revokingCert.cert.certificateNumber;
      setRevokingCert(null);
      setCertError(null);
      const msg = `Certificate ${num} revoked.`;
      setCertNotice(msg);
      setCertPdfUrl(null);
      toast.success(msg);
      invalidateCache("admin:audit");
      await load();
    } catch {
      const msg = "Network error while revoking certificate";
      setRevokeError(msg);
      toast.error(msg);
    } finally {
      setRevokeBusy(false);
    }
  }

  if (!canRead) {
    return (
      <AccessRestrictedCard message="You do not have permission to access canonical sacramental registers or certificates." />
    );
  }

  return (
    <div className="space-y-8">
      <Card eyebrow="Canonical Ledger" title="Record Canonical Sacramental Register Entry">
        <form noValidate onSubmit={addRegister} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="reg-type" label="Sacrament Type">
            <Select
              id="reg-type"
              value={sacramentType}
              onChange={(e) => setSacramentType(e.target.value)}
            >
              <option value="BAPTISM">Baptism</option>
              <option value="MARRIAGE">Marriage</option>
              <option value="CONFIRMATION">Confirmation</option>
              <option value="FUNERAL">Funeral</option>
              <option value="ANOINTING">Anointing of the Sick</option>
            </Select>
          </FormField>
          <FormField
            id="reg-book"
            label="Book Number"
            required
            error={createFieldErrors.bookNumber}
          >
            <Input
              id="reg-book"
              type="text"
              required
              maxLength={24}
              placeholder="Book #"
              invalid={Boolean(createFieldErrors.bookNumber)}
              aria-describedby={getFieldDescribedBy("reg-book", createFieldErrors.bookNumber)}
              value={bookNumber}
              onChange={(e) => {
                setBookNumber(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "bookNumber"));
              }}
            />
          </FormField>
          <FormField
            id="reg-page"
            label="Page Number"
            required
            error={createFieldErrors.pageNumber}
          >
            <Input
              id="reg-page"
              type="text"
              required
              maxLength={24}
              placeholder="Page #"
              invalid={Boolean(createFieldErrors.pageNumber)}
              aria-describedby={getFieldDescribedBy("reg-page", createFieldErrors.pageNumber)}
              value={pageNumber}
              onChange={(e) => {
                setPageNumber(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "pageNumber"));
              }}
            />
          </FormField>
          <FormField
            id="reg-line"
            label="Line Number"
            required
            error={createFieldErrors.lineNumber}
          >
            <Input
              id="reg-line"
              type="text"
              required
              maxLength={24}
              placeholder="Line #"
              invalid={Boolean(createFieldErrors.lineNumber)}
              aria-describedby={getFieldDescribedBy("reg-line", createFieldErrors.lineNumber)}
              value={lineNumber}
              onChange={(e) => {
                setLineNumber(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "lineNumber"));
              }}
            />
          </FormField>
          <FormField
            id="reg-date"
            label="Sacrament Date"
            required
            error={createFieldErrors.sacramentDate}
          >
            <Input
              id="reg-date"
              type="date"
              required
              invalid={Boolean(createFieldErrors.sacramentDate)}
              aria-describedby={getFieldDescribedBy("reg-date", createFieldErrors.sacramentDate)}
              value={sacramentDate}
              onChange={(e) => {
                setSacramentDate(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "sacramentDate"));
              }}
            />
          </FormField>
          <FormField
            id="reg-subject"
            label="Subject Full Name"
            required
            error={createFieldErrors.subjectFullName}
          >
            <Input
              id="reg-subject"
              type="text"
              required
              minLength={2}
              maxLength={120}
              placeholder="Subject Full Name"
              invalid={Boolean(createFieldErrors.subjectFullName)}
              aria-describedby={getFieldDescribedBy(
                "reg-subject",
                createFieldErrors.subjectFullName
              )}
              value={subjectFullName}
              onChange={(e) => {
                setSubjectFullName(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "subjectFullName"));
              }}
            />
          </FormField>
          <FormField
            id="reg-secondary"
            label="Spouse / Co-Subject"
            optionalLabel="Optional"
            error={createFieldErrors.secondaryFullName}
          >
            <Input
              id="reg-secondary"
              type="text"
              maxLength={120}
              placeholder="Spouse / Co-Subject Name"
              invalid={Boolean(createFieldErrors.secondaryFullName)}
              aria-describedby={getFieldDescribedBy(
                "reg-secondary",
                createFieldErrors.secondaryFullName
              )}
              value={secondaryFullName}
              onChange={(e) => {
                setSecondaryFullName(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "secondaryFullName"));
              }}
            />
          </FormField>
          <FormField
            id="reg-celebrant"
            label="Celebrant Name"
            required
            error={createFieldErrors.celebrantName}
          >
            <Input
              id="reg-celebrant"
              type="text"
              required
              minLength={2}
              maxLength={120}
              placeholder="Celebrant Name"
              invalid={Boolean(createFieldErrors.celebrantName)}
              aria-describedby={getFieldDescribedBy(
                "reg-celebrant",
                createFieldErrors.celebrantName
              )}
              value={celebrantName}
              onChange={(e) => {
                setCelebrantName(e.target.value);
                setCreateFieldErrors((prev) => omitFieldError(prev, "celebrantName"));
              }}
            />
          </FormField>
          <div className="flex justify-end sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
            >
              {creating ? (
                <>
                  <Spinner className="h-4 w-4" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Register Entry"
              )}
            </button>
          </div>
        </form>
        {createError && (
          <div className="mt-3">
            <FormAlert tone="error">{createError}</FormAlert>
          </div>
        )}
        {createNotice && (
          <div className="mt-3">
            <FormAlert tone="success">{createNotice}</FormAlert>
          </div>
        )}
      </Card>

      <Card
        eyebrow="Books & Pages"
        title="Sacramental Registers"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {registerError && (
          <div className="mb-4">
            <FormAlert tone="error">{registerError}</FormAlert>
          </div>
        )}
        {registerNotice && (
          <div className="mb-4">
            <FormAlert tone="success">{registerNotice}</FormAlert>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveQuery(searchQuery);
          }}
          className="mb-5 flex flex-wrap items-end gap-3 text-sm"
        >
          <div className="min-w-0 flex-1">
            <FormField id="reg-search" label="Search Registers">
              <Input
                id="reg-search"
                type="search"
                uiSize="sm"
                placeholder="Search registers by name, volume, or priest..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </FormField>
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex min-h-6 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
          >
            {searching ? (
              <>
                <Spinner className="h-3.5 w-3.5" />
                <span>Searching...</span>
              </>
            ) : (
              "Search"
            )}
          </button>
          {activeQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveQuery("");
              }}
              className="min-h-6 whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
            >
              Clear
            </button>
          )}
        </form>

        {loading || searching ? (
          <SectionLoader label="Loading sacramental registers..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {registers.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No sacramental register entries found.
            </li>
          ) : (
            registers.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <span className="min-w-0 text-ink">
                  <strong className="font-medium">{r.subjectFullName}</strong>
                  {r.secondaryFullName ? (
                    <span className="text-ink-secondary"> &amp; {r.secondaryFullName}</span>
                  ) : null}{" "}
                  <span className="text-xs text-muted-stone">
                    ({r.sacramentType} · {r.sacramentDate} · Bk {r.bookNumber}/Pg {r.pageNumber}/Ln{" "}
                    {r.lineNumber} · {r.celebrantName})
                  </span>
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openIssueModal(r)}
                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-ink-secondary"
                  >
                    Issue Certificate PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(r)}
                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setDeletingReg(r);
                    }}
                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3.5 py-1.5 text-xs font-semibold text-crimson-deep transition-colors hover:bg-crimson-wash"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))
          )}
          </ul>
        )}
      </Card>

      <Card
        eyebrow="QR Verification"
        title="Issued Sacramental Certificates"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {certError && (
          <div className="mb-4">
            <FormAlert tone="error">{certError}</FormAlert>
          </div>
        )}
        {certNotice && (
          <div className="mb-4">
            <FormAlert tone="success">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{certNotice}</span>
                {certPdfUrl && (
                  <a
                    href={certPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whitespace-nowrap rounded-lg bg-olive px-3 py-1 font-semibold text-walnut-ink hover:opacity-90"
                  >
                    Print PDF
                  </a>
                )}
              </div>
            </FormAlert>
          </div>
        )}
        {loading ? (
          <SectionLoader label="Loading issued certificates..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {certs.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No certificates issued yet.
            </li>
          ) : (
            certs.map((c) => (
              <li key={c.cert.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-ink">
                  <span className="font-mono text-xs text-umber">{c.cert.certificateNumber}</span>
                  <span>
                    {c.subjectFullName} ({c.sacramentType})
                  </span>
                  <span className="text-xs text-muted-stone">· {c.cert.purpose}</span>
                  <StatusBadge status={c.cert.status} />
                </span>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/api/admin/sacraments/certificates/${c.cert.id}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-olive px-3.5 py-1.5 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                  >
                    Print PDF
                  </a>
                  {c.cert.status === "VALID" && canRevokeCert && (
                    <button
                      type="button"
                      onClick={() => openRevokeModal(c)}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-crimson px-3.5 py-1.5 text-xs font-semibold text-walnut-ink transition-opacity hover:opacity-90"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </li>
            ))
          )}
          </ul>
        )}
      </Card>

      <FormModal
        open={editingReg !== null}
        title="Edit Sacramental Register Entry"
        busy={editBusy}
        size="lg"
        onClose={() => setEditingReg(null)}
      >
        <form noValidate onSubmit={submitEditRegister} className="grid gap-4 text-sm sm:grid-cols-2">
          <FormField id="edit-reg-type" label="Sacrament Type">
            <Select
              id="edit-reg-type"
              value={editType}
              onChange={(e) => setEditType(e.target.value)}
            >
              <option value="BAPTISM">Baptism</option>
              <option value="MARRIAGE">Marriage</option>
              <option value="CONFIRMATION">Confirmation</option>
              <option value="FUNERAL">Funeral</option>
              <option value="ANOINTING">Anointing of the Sick</option>
            </Select>
          </FormField>
          <FormField
            id="edit-reg-date"
            label="Sacrament Date"
            required
            error={editFieldErrors.sacramentDate}
          >
            <Input
              id="edit-reg-date"
              type="date"
              required
              invalid={Boolean(editFieldErrors.sacramentDate)}
              aria-describedby={getFieldDescribedBy(
                "edit-reg-date",
                editFieldErrors.sacramentDate
              )}
              value={editDate}
              onChange={(e) => {
                setEditDate(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "sacramentDate"));
              }}
            />
          </FormField>
          <FormField
            id="edit-reg-book"
            label="Book Number"
            required
            error={editFieldErrors.bookNumber}
          >
            <Input
              id="edit-reg-book"
              type="text"
              required
              maxLength={24}
              invalid={Boolean(editFieldErrors.bookNumber)}
              aria-describedby={getFieldDescribedBy("edit-reg-book", editFieldErrors.bookNumber)}
              value={editBook}
              onChange={(e) => {
                setEditBook(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "bookNumber"));
              }}
            />
          </FormField>
          <FormField
            id="edit-reg-page"
            label="Page Number"
            required
            error={editFieldErrors.pageNumber}
          >
            <Input
              id="edit-reg-page"
              type="text"
              required
              maxLength={24}
              invalid={Boolean(editFieldErrors.pageNumber)}
              aria-describedby={getFieldDescribedBy("edit-reg-page", editFieldErrors.pageNumber)}
              value={editPage}
              onChange={(e) => {
                setEditPage(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "pageNumber"));
              }}
            />
          </FormField>
          <FormField
            id="edit-reg-line"
            label="Line Number"
            required
            error={editFieldErrors.lineNumber}
          >
            <Input
              id="edit-reg-line"
              type="text"
              required
              maxLength={24}
              invalid={Boolean(editFieldErrors.lineNumber)}
              aria-describedby={getFieldDescribedBy("edit-reg-line", editFieldErrors.lineNumber)}
              value={editLine}
              onChange={(e) => {
                setEditLine(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "lineNumber"));
              }}
            />
          </FormField>
          <FormField
            id="edit-reg-celebrant"
            label="Celebrant Name"
            required
            error={editFieldErrors.celebrantName}
          >
            <Input
              id="edit-reg-celebrant"
              type="text"
              required
              minLength={2}
              maxLength={120}
              invalid={Boolean(editFieldErrors.celebrantName)}
              aria-describedby={getFieldDescribedBy(
                "edit-reg-celebrant",
                editFieldErrors.celebrantName
              )}
              value={editCelebrant}
              onChange={(e) => {
                setEditCelebrant(e.target.value);
                setEditFieldErrors((prev) => omitFieldError(prev, "celebrantName"));
              }}
            />
          </FormField>
          <div className="sm:col-span-2">
            <FormField
              id="edit-reg-subject"
              label="Subject Full Name"
              required
              error={editFieldErrors.subjectFullName}
            >
              <Input
                id="edit-reg-subject"
                type="text"
                required
                minLength={2}
                maxLength={120}
                invalid={Boolean(editFieldErrors.subjectFullName)}
                aria-describedby={getFieldDescribedBy(
                  "edit-reg-subject",
                  editFieldErrors.subjectFullName
                )}
                value={editSubject}
                onChange={(e) => {
                  setEditSubject(e.target.value);
                  setEditFieldErrors((prev) => omitFieldError(prev, "subjectFullName"));
                }}
              />
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FormField
              id="edit-reg-secondary"
              label="Spouse / Co-Subject"
              optionalLabel="Optional"
              error={editFieldErrors.secondaryFullName}
            >
              <Input
                id="edit-reg-secondary"
                type="text"
                maxLength={120}
                invalid={Boolean(editFieldErrors.secondaryFullName)}
                aria-describedby={getFieldDescribedBy(
                  "edit-reg-secondary",
                  editFieldErrors.secondaryFullName
                )}
                value={editSecondary}
                onChange={(e) => {
                  setEditSecondary(e.target.value);
                  setEditFieldErrors((prev) => omitFieldError(prev, "secondaryFullName"));
                }}
              />
            </FormField>
          </div>

          {editError && (
            <div className="sm:col-span-2">
              <FormAlert tone="error">{editError}</FormAlert>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
            <button
              type="button"
              disabled={editBusy}
              onClick={() => setEditingReg(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
            >
              {editBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Register Changes"
              )}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        open={issuingReg !== null}
        title="Issue Sacramental Certificate"
        subtitle={
          issuingReg
            ? `${issuingReg.subjectFullName} (${issuingReg.sacramentType} · Bk ${issuingReg.bookNumber}/Pg ${issuingReg.pageNumber}/Ln ${issuingReg.lineNumber})`
            : undefined
        }
        busy={issueBusy}
        size="md"
        onClose={() => setIssuingReg(null)}
      >
        <form noValidate onSubmit={submitIssueCert} className="space-y-4 text-sm">
          <FormField
            id="issue-cert-purpose"
            label="Purpose of Certificate"
            required
            error={issueFieldErrors.purpose}
            charCount={{ current: issuePurpose.length, max: 160 }}
          >
            <Input
              id="issue-cert-purpose"
              type="text"
              required
              minLength={3}
              maxLength={160}
              invalid={Boolean(issueFieldErrors.purpose)}
              aria-describedby={getFieldDescribedBy(
                "issue-cert-purpose",
                issueFieldErrors.purpose
              )}
              value={issuePurpose}
              onChange={(e) => {
                setIssuePurpose(e.target.value);
                setIssueFieldErrors((prev) => omitFieldError(prev, "purpose"));
              }}
            />
          </FormField>

          {issueError && <FormAlert tone="error">{issueError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={issueBusy}
              onClick={() => setIssuingReg(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={issueBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
            >
              {issueBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Issuing...</span>
                </>
              ) : (
                "Issue Certificate"
              )}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        open={revokingCert !== null}
        title={
          revokingCert
            ? `Revoke Sacramental Certificate (${revokingCert.cert.certificateNumber})`
            : "Revoke Sacramental Certificate"
        }
        subtitle="Revoked certificates remain in the canonical ledger with their QR verification status updated to REVOKED."
        busy={revokeBusy}
        size="md"
        onClose={() => setRevokingCert(null)}
      >
        <form noValidate onSubmit={submitRevokeCert} className="space-y-4 text-sm">
          <FormField
            id="revoke-cert-reason"
            label="Mandatory Revocation Reason"
            required
            error={revokeFieldErrors.reason}
            charCount={{ current: revokeReason.length, max: 500 }}
          >
            <Textarea
              id="revoke-cert-reason"
              rows={3}
              required
              minLength={5}
              maxLength={500}
              invalid={Boolean(revokeFieldErrors.reason)}
              aria-describedby={getFieldDescribedBy(
                "revoke-cert-reason",
                revokeFieldErrors.reason
              )}
              value={revokeReason}
              onChange={(e) => {
                setRevokeReason(e.target.value);
                setRevokeFieldErrors((prev) => omitFieldError(prev, "reason"));
              }}
            />
          </FormField>

          {revokeError && <FormAlert tone="error">{revokeError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={revokeBusy}
              onClick={() => setRevokingCert(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={revokeBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-crimson px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-crimson-deep disabled:opacity-60"
            >
              {revokeBusy ? (
                <>
                  <Spinner className="h-3.5 w-3.5" />
                  <span>Revoking...</span>
                </>
              ) : (
                "Confirm Revocation"
              )}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmDialog
        open={deletingReg !== null}
        title="Delete Register Entry"
        description={`Delete canonical register entry for ${deletingReg?.subjectFullName ?? ""}? Entries with issued certificates cannot be deleted.`}
        confirmLabel="Confirm Deletion"
        tone="danger"
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          if (!deleteBusy) setDeletingReg(null);
        }}
        onConfirm={executeDeleteRegister}
      />
    </div>
  );
}
