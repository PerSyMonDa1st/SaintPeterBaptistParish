"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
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
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<RegistersCacheData>(REGISTERS_CACHE_KEY);

  const [registers, setRegisters] = useState<RegisterRow[]>(
    () => initialCached?.registers ?? []
  );
  const [certs, setCerts] = useState<CertRow[]>(() => initialCached?.certs ?? []);
  const [canRevokeCert, setCanRevokeCert] = useState(
    () => initialCached?.canRevokeCert ?? false
  );
  const [loading, setLoading] = useState(!initialCached);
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

  const [createError, setCreateError] = useState<string | null>(null);
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registerNotice, setRegisterNotice] = useState<string | null>(null);
  const [certError, setCertError] = useState<string | null>(null);
  const [certNotice, setCertNotice] = useState<string | null>(null);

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

  // Delete Register ConfirmDialog state
  const [deletingReg, setDeletingReg] = useState<RegisterRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Issue Certificate modal state
  const [issuingReg, setIssuingReg] = useState<RegisterRow | null>(null);
  const [issuePurpose, setIssuePurpose] = useState("For Reference Purposes");
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);

  // Revoke Certificate modal state
  const [revokingCert, setRevokingCert] = useState<CertRow | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const load = useCallback(
    async (query: string = activeQuery) => {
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
          router.push("/admin/login");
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
          canRevokeCert: Boolean(cJson.canRevokeCert),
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
    [activeQuery, router]
  );

  useEffect(() => {
    void load(activeQuery);
  }, [load, activeQuery]);

  useEffect(() => {
    if (!editingReg && !issuingReg && !revokingCert) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingReg && !editBusy) setEditingReg(null);
        if (issuingReg && !issueBusy) setIssuingReg(null);
        if (revokingCert && !revokeBusy) setRevokingCert(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingReg, editBusy, issuingReg, issueBusy, revokingCert, revokeBusy]);

  async function addRegister(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreateError(null);
    setCreateNotice(null);
    setCreating(true);
    try {
      const res = await fetch("/api/admin/sacraments/registers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sacramentType,
          bookNumber,
          pageNumber,
          lineNumber,
          sacramentDate,
          subjectFullName,
          secondaryFullName: secondaryFullName.trim() || null,
          celebrantName,
          canonicalData: {},
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to add register entry";
        setCreateError(msg);
        toast.error(msg);
        return;
      }
      setSubjectFullName("");
      setSecondaryFullName("");
      const msg = "Canonical sacramental register entry recorded.";
      setCreateNotice(msg);
      toast.success(msg);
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
    setEditingReg(reg);
  }

  async function submitEditRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!editingReg || editBusy) return;
    setEditBusy(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/admin/sacraments/registers/${editingReg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sacramentType: editType,
          bookNumber: editBook,
          pageNumber: editPage,
          lineNumber: editLine,
          sacramentDate: editDate,
          subjectFullName: editSubject,
          secondaryFullName: editSecondary.trim() || null,
          celebrantName: editCelebrant,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(data.error ?? "Failed to update register entry");
        return;
      }
      setEditingReg(null);
      setRegisterError(null);
      const msg = "Sacramental register entry updated.";
      setRegisterNotice(msg);
      toast.success(msg);
      await load();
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
        router.push("/admin/login");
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
      await load();
    } finally {
      setDeleteBusy(false);
    }
  }

  function openIssueModal(reg: RegisterRow) {
    setIssuePurpose("For Reference Purposes");
    setIssueError(null);
    setIssuingReg(reg);
  }

  async function submitIssueCert(e: React.FormEvent) {
    e.preventDefault();
    if (!issuingReg || issueBusy) return;
    setIssueError(null);
    if (issuePurpose.trim().length < 3) {
      setIssueError("Purpose must be at least 3 characters.");
      return;
    }
    setIssueBusy(true);
    try {
      const res = await fetch("/api/admin/sacraments/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registerId: issuingReg.id,
          purpose: issuePurpose.trim(),
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        certificate?: { certificateNumber: string };
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to issue certificate";
        setIssueError(msg);
        toast.error(msg);
        return;
      }
      setIssuingReg(null);
      setCertError(null);
      const msg = `Issued certificate ${data.certificate?.certificateNumber ?? ""}.`;
      setCertNotice(msg);
      toast.success(msg);
      await load();
    } finally {
      setIssueBusy(false);
    }
  }

  function openRevokeModal(cert: CertRow) {
    setRevokeReason("");
    setRevokeError(null);
    setRevokingCert(cert);
  }

  async function submitRevokeCert(e: React.FormEvent) {
    e.preventDefault();
    if (!revokingCert || revokeBusy) return;
    setRevokeError(null);
    if (revokeReason.trim().length < 5) {
      setRevokeError("Revocation reason must be at least 5 characters.");
      return;
    }
    setRevokeBusy(true);
    try {
      const res = await fetch(`/api/admin/sacraments/certificates/${revokingCert.cert.id}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: revokeReason.trim() }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to revoke certificate";
        setRevokeError(msg);
        toast.error(msg);
        return;
      }
      const num = revokingCert.cert.certificateNumber;
      setRevokingCert(null);
      setCertError(null);
      const msg = `Certificate ${num} revoked.`;
      setCertNotice(msg);
      toast.success(msg);
      await load();
    } finally {
      setRevokeBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <Card eyebrow="Canonical Ledger" title="Record Canonical Sacramental Register Entry">
        <form onSubmit={addRegister} className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="reg-type" className="mb-1 block text-xs font-medium text-ink">
              Sacrament Type
            </label>
            <select
              id="reg-type"
              value={sacramentType}
              onChange={(e) => setSacramentType(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            >
              <option value="BAPTISM">BAPTISM</option>
              <option value="MARRIAGE">MARRIAGE</option>
              <option value="CONFIRMATION">CONFIRMATION</option>
              <option value="FUNERAL">FUNERAL</option>
              <option value="ANOINTING">ANOINTING</option>
            </select>
          </div>
          <div>
            <label htmlFor="reg-book" className="mb-1 block text-xs font-medium text-ink">
              Book Number
            </label>
            <input
              id="reg-book"
              type="text"
              required
              placeholder="Book #"
              value={bookNumber}
              onChange={(e) => setBookNumber(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="reg-page" className="mb-1 block text-xs font-medium text-ink">
              Page Number
            </label>
            <input
              id="reg-page"
              type="text"
              required
              placeholder="Page #"
              value={pageNumber}
              onChange={(e) => setPageNumber(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="reg-line" className="mb-1 block text-xs font-medium text-ink">
              Line Number
            </label>
            <input
              id="reg-line"
              type="text"
              required
              placeholder="Line #"
              value={lineNumber}
              onChange={(e) => setLineNumber(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="reg-date" className="mb-1 block text-xs font-medium text-ink">
              Sacrament Date
            </label>
            <input
              id="reg-date"
              type="date"
              required
              value={sacramentDate}
              onChange={(e) => setSacramentDate(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="reg-subject" className="mb-1 block text-xs font-medium text-ink">
              Subject Full Name
            </label>
            <input
              id="reg-subject"
              type="text"
              required
              placeholder="Subject Full Name"
              value={subjectFullName}
              onChange={(e) => setSubjectFullName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="reg-secondary" className="mb-1 block text-xs font-medium text-ink">
              Spouse / Co-Subject (optional)
            </label>
            <input
              id="reg-secondary"
              type="text"
              placeholder="Spouse / Co-Subject Name"
              value={secondaryFullName}
              onChange={(e) => setSecondaryFullName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="reg-celebrant" className="mb-1 block text-xs font-medium text-ink">
              Celebrant Name
            </label>
            <input
              id="reg-celebrant"
              type="text"
              required
              placeholder="Celebrant Name"
              value={celebrantName}
              onChange={(e) => setCelebrantName(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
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
          <p role="alert" className="mt-3 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {createError}
          </p>
        )}
        {createNotice && (
          <p role="status" className="mt-3 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {createNotice}
          </p>
        )}
      </Card>

      <Card
        eyebrow="Books & Pages"
        title="Sacramental Registers"
        action={<InlineRefreshBadge visible={refreshing} />}
      >
        {registerError && (
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {registerError}
          </p>
        )}
        {registerNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {registerNotice}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveQuery(searchQuery);
          }}
          className="mb-5 flex flex-wrap items-end gap-3 text-sm"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="reg-search" className="mb-1 block text-xs font-medium text-ink">
              Search Registers
            </label>
            <input
              id="reg-search"
              type="search"
              placeholder="Search registers by name, volume, or priest..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2"
            />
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
          <p role="alert" className="mb-4 rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-xs text-crimson-deep">
            {certError}
          </p>
        )}
        {certNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-xs text-olive">
            {certNotice}
          </p>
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

      {editingReg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editBusy) setEditingReg(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-register-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-register-title" className="font-serif text-xl font-normal text-ink">
              Edit Sacramental Register Entry
            </h2>
            <form onSubmit={submitEditRegister} className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <label htmlFor="edit-reg-type" className="mb-1 block text-xs font-medium text-ink">
                  Sacrament Type
                </label>
                <select
                  id="edit-reg-type"
                  value={editType}
                  onChange={(e) => setEditType(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                >
                  <option value="BAPTISM">BAPTISM</option>
                  <option value="MARRIAGE">MARRIAGE</option>
                  <option value="CONFIRMATION">CONFIRMATION</option>
                  <option value="FUNERAL">FUNERAL</option>
                  <option value="ANOINTING">ANOINTING</option>
                </select>
              </div>
              <div>
                <label htmlFor="edit-reg-date" className="mb-1 block text-xs font-medium text-ink">
                  Sacrament Date
                </label>
                <input
                  id="edit-reg-date"
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-reg-book" className="mb-1 block text-xs font-medium text-ink">
                  Book Number
                </label>
                <input
                  id="edit-reg-book"
                  type="text"
                  required
                  value={editBook}
                  onChange={(e) => setEditBook(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-reg-page" className="mb-1 block text-xs font-medium text-ink">
                  Page Number
                </label>
                <input
                  id="edit-reg-page"
                  type="text"
                  required
                  value={editPage}
                  onChange={(e) => setEditPage(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-reg-line" className="mb-1 block text-xs font-medium text-ink">
                  Line Number
                </label>
                <input
                  id="edit-reg-line"
                  type="text"
                  required
                  value={editLine}
                  onChange={(e) => setEditLine(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-reg-celebrant" className="mb-1 block text-xs font-medium text-ink">
                  Celebrant Name
                </label>
                <input
                  id="edit-reg-celebrant"
                  type="text"
                  required
                  value={editCelebrant}
                  onChange={(e) => setEditCelebrant(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="edit-reg-subject" className="mb-1 block text-xs font-medium text-ink">
                  Subject Full Name
                </label>
                <input
                  id="edit-reg-subject"
                  type="text"
                  required
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="edit-reg-secondary" className="mb-1 block text-xs font-medium text-ink">
                  Spouse / Co-Subject (optional)
                </label>
                <input
                  id="edit-reg-secondary"
                  type="text"
                  value={editSecondary}
                  onChange={(e) => setEditSecondary(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>

              {editError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep sm:col-span-2"
                >
                  {editError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2 sm:col-span-2">
                <button
                  type="button"
                  disabled={editBusy}
                  onClick={() => setEditingReg(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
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
          </div>
        </div>
      )}

      {issuingReg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!issueBusy) setIssuingReg(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="issue-cert-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="issue-cert-title" className="font-serif text-xl font-normal text-ink">
              Issue Sacramental Certificate
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              {issuingReg.subjectFullName} ({issuingReg.sacramentType} · Bk {issuingReg.bookNumber}/Pg{" "}
              {issuingReg.pageNumber}/Ln {issuingReg.lineNumber})
            </p>
            <form onSubmit={submitIssueCert} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="issue-cert-purpose" className="mb-1 block text-xs font-medium text-ink">
                  Purpose of Certificate
                </label>
                <input
                  id="issue-cert-purpose"
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  value={issuePurpose}
                  onChange={(e) => setIssuePurpose(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {issueError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {issueError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={issueBusy}
                  onClick={() => setIssuingReg(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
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
          </div>
        </div>
      )}

      {revokingCert && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!revokeBusy) setRevokingCert(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-cert-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="revoke-cert-title" className="font-serif text-xl font-normal text-ink">
              Revoke Sacramental Certificate ({revokingCert.cert.certificateNumber})
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              Revoked certificates remain in the canonical ledger with their QR verification status updated to REVOKED.
            </p>
            <form onSubmit={submitRevokeCert} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="revoke-cert-reason" className="mb-1 block text-xs font-medium text-ink">
                  Mandatory Revocation Reason
                </label>
                <textarea
                  id="revoke-cert-reason"
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {revokeError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {revokeError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={revokeBusy}
                  onClick={() => setRevokingCert(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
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
          </div>
        </div>
      )}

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
