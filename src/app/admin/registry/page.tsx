"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, StatusBadge } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InlineRefreshBadge, SectionLoader, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { getCached, setCached } from "@/lib/client-cache";
import { todayPhtDateString } from "@/lib/time-slots";

interface FamilyRow {
  id: string;
  familyName: string;
  address: string | null;
  barangayZone: string | null;
  primaryPhone: string | null;
  primaryEmail: string | null;
  notes: string | null;
}

interface ParishionerRow {
  id: string;
  familyId: string | null;
  firstName: string;
  middleName: string | null;
  lastName: string;
  email: string | null;
  phone: string | null;
  householdRole: string | null;
  isActive: boolean;
}

interface MinistryRow {
  id: string;
  name: string;
  category: "LITURGICAL" | "SOCIAL_ACTION" | "YOUTH" | "FORMATION" | "FINANCE_ADMIN";
  description: string | null;
  isActive: boolean;
}

interface MembershipRow {
  id: string;
  ministryId: string;
  ministryName: string | null;
  parishionerId: string;
  parishionerFirstName: string | null;
  parishionerLastName: string | null;
  roleTitle: string | null;
  joinedDate: string | null;
  status: "ACTIVE" | "INACTIVE";
}

interface RegistryCacheData {
  families: FamilyRow[];
  parishioners: ParishionerRow[];
  ministries: MinistryRow[];
  memberships: MembershipRow[];
  canManage: boolean;
  canManageOwn: boolean;
}

const REGISTRY_CACHE_KEY = "admin:registry";

export default function AdminRegistryPage() {
  const router = useRouter();
  const toast = useToast();
  const initialCached = getCached<RegistryCacheData>(REGISTRY_CACHE_KEY);

  const [families, setFamilies] = useState<FamilyRow[]>(() => initialCached?.families ?? []);
  const [parishioners, setParishioners] = useState<ParishionerRow[]>(
    () => initialCached?.parishioners ?? []
  );
  const [ministries, setMinistries] = useState<MinistryRow[]>(
    () => initialCached?.ministries ?? []
  );
  const [memberships, setMemberships] = useState<MembershipRow[]>(
    () => initialCached?.memberships ?? []
  );
  const [canManage, setCanManage] = useState(() => initialCached?.canManage ?? true);
  const [canManageOwn, setCanManageOwn] = useState(() => initialCached?.canManageOwn ?? false);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [parishionerError, setParishionerError] = useState<string | null>(null);
  const [parishionerNotice, setParishionerNotice] = useState<string | null>(null);
  const [ministryError, setMinistryError] = useState<string | null>(null);
  const [ministryNotice, setMinistryNotice] = useState<string | null>(null);
  const [familyError, setFamilyError] = useState<string | null>(null);
  const [familyNotice, setFamilyNotice] = useState<string | null>(null);
  const [directoryNotice, setDirectoryNotice] = useState<string | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [membershipNotice, setMembershipNotice] = useState<string | null>(null);

  // Add Parishioner / Family form
  const [existingFamilyId, setExistingFamilyId] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [householdRole, setHouseholdRole] = useState("");
  const [savingParishioner, setSavingParishioner] = useState(false);

  // Add Ministry form
  const [ministryName, setMinistryName] = useState("");
  const [ministryCategory, setMinistryCategory] =
    useState<MinistryRow["category"]>("LITURGICAL");
  const [ministryDesc, setMinistryDesc] = useState("");
  const [savingMinistry, setSavingMinistry] = useState(false);

  // Search Parishioners (?q=)
  const [parSearch, setParSearch] = useState("");
  const [activeQuery, setActiveQuery] = useState("");

  // Assign Membership form
  const [memMinistryId, setMemMinistryId] = useState(
    () => initialCached?.ministries.find((m) => m.isActive)?.id ?? ""
  );
  const [memParishionerId, setMemParishionerId] = useState(
    () => initialCached?.parishioners.find((p) => p.isActive)?.id ?? ""
  );
  const [memRoleTitle, setMemRoleTitle] = useState("");
  const [memJoinedDate, setMemJoinedDate] = useState(() => todayPhtDateString());
  const [savingMembership, setSavingMembership] = useState(false);

  // Standalone Add Family form
  const [newFamName, setNewFamName] = useState("");
  const [newFamZone, setNewFamZone] = useState("");
  const [newFamPhone, setNewFamPhone] = useState("");
  const [savingFamily, setSavingFamily] = useState(false);

  // Edit Modals
  const [editingFam, setEditingFam] = useState<FamilyRow | null>(null);
  const [editFamName, setEditFamName] = useState("");
  const [editFamZone, setEditFamZone] = useState("");
  const [editFamPhone, setEditFamPhone] = useState("");
  const [editFamEmail, setEditFamEmail] = useState("");
  const [editFamAddress, setEditFamAddress] = useState("");
  const [editFamBusy, setEditFamBusy] = useState(false);
  const [editFamError, setEditFamError] = useState<string | null>(null);

  const [editingPar, setEditingPar] = useState<ParishionerRow | null>(null);
  const [editParFamilyId, setEditParFamilyId] = useState("");
  const [editParFirst, setEditParFirst] = useState("");
  const [editParLast, setEditParLast] = useState("");
  const [editParEmail, setEditParEmail] = useState("");
  const [editParPhone, setEditParPhone] = useState("");
  const [editParRole, setEditParRole] = useState("");
  const [editParBusy, setEditParBusy] = useState(false);
  const [editParError, setEditParError] = useState<string | null>(null);

  const [editingMin, setEditingMin] = useState<MinistryRow | null>(null);
  const [editMinName, setEditMinName] = useState("");
  const [editMinCat, setEditMinCat] = useState<MinistryRow["category"]>("LITURGICAL");
  const [editMinDesc, setEditMinDesc] = useState("");
  const [editMinBusy, setEditMinBusy] = useState(false);
  const [editMinError, setEditMinError] = useState<string | null>(null);

  const [editingMem, setEditingMem] = useState<MembershipRow | null>(null);
  const [editMemRole, setEditMemRole] = useState("");
  const [editMemJoined, setEditMemJoined] = useState("");
  const [editMemStatus, setEditMemStatus] = useState<"ACTIVE" | "INACTIVE">("ACTIVE");
  const [editMemBusy, setEditMemBusy] = useState(false);
  const [editMemError, setEditMemError] = useState<string | null>(null);

  // Shared ConfirmDialog
  const [confirmState, setConfirmState] = useState<
    | { kind: "DELETE_FAMILY"; fam: FamilyRow }
    | { kind: "TOGGLE_PARISHIONER"; par: ParishionerRow }
    | { kind: "DELETE_PARISHIONER"; par: ParishionerRow }
    | { kind: "TOGGLE_MINISTRY"; min: MinistryRow }
    | { kind: "DELETE_MINISTRY"; min: MinistryRow }
    | { kind: "REMOVE_MEMBERSHIP"; mem: MembershipRow }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const load = useCallback(
    async (query: string = activeQuery) => {
      setLoadError(null);
      const trimmed = query.trim();
      if (trimmed) {
        setSearching(true);
      } else if (getCached<RegistryCacheData>(REGISTRY_CACHE_KEY)) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const pUrl = trimmed
          ? `/api/admin/registry/parishioners?q=${encodeURIComponent(trimmed)}`
          : "/api/admin/registry/parishioners";
        const [pRes, mRes, fRes] = await Promise.all([
          fetch(pUrl),
          fetch("/api/admin/registry/ministries"),
          fetch("/api/admin/registry/families"),
        ]);

        if (pRes.status === 401 || mRes.status === 401 || fRes.status === 401) {
          router.push("/admin/login");
          return;
        }
        if (!pRes.ok) {
          const d = (await pRes.json().catch(() => ({}))) as { error?: string };
          setLoadError(d.error ?? "Failed to load parishioners");
          return;
        }
        if (!mRes.ok) {
          const d = (await mRes.json().catch(() => ({}))) as { error?: string };
          setLoadError(d.error ?? "Failed to load ministries");
          return;
        }

        const pJson = (await pRes.json()) as {
          parishioners: ParishionerRow[];
          canManage?: boolean;
        };
        const mJson = (await mRes.json()) as {
          ministries: MinistryRow[];
          memberships: MembershipRow[];
          canManage?: boolean;
          canManageOwn?: boolean;
        };
        let loadedFamilies = getCached<RegistryCacheData>(REGISTRY_CACHE_KEY)?.families ?? [];
        if (fRes.ok) {
          const fJson = (await fRes.json()) as { families: FamilyRow[] };
          loadedFamilies = fJson.families ?? [];
          setFamilies(loadedFamilies);
        }

        const loadedPars = pJson.parishioners ?? [];
        const loadedMins = mJson.ministries ?? [];
        const loadedMems = mJson.memberships ?? [];
        const resolvedCanManage = Boolean(pJson.canManage ?? mJson.canManage);
        const resolvedCanManageOwn = Boolean(mJson.canManageOwn);

        if (!trimmed) {
          setCached(REGISTRY_CACHE_KEY, {
            families: loadedFamilies,
            parishioners: loadedPars,
            ministries: loadedMins,
            memberships: loadedMems,
            canManage: resolvedCanManage,
            canManageOwn: resolvedCanManageOwn,
          });
        }

        setParishioners(loadedPars);
        setMinistries(loadedMins);
        setMemberships(loadedMems);
        setCanManage(resolvedCanManage);
        setCanManageOwn(resolvedCanManageOwn);

        const activeMin = loadedMins.filter((m) => m.isActive);
        setMemMinistryId((prev) =>
          prev && activeMin.some((m) => m.id === prev) ? prev : (activeMin[0]?.id ?? "")
        );
        const activePar = loadedPars.filter((p) => p.isActive);
        setMemParishionerId((prev) =>
          prev && activePar.some((p) => p.id === prev) ? prev : (activePar[0]?.id ?? "")
        );
      } catch {
        setLoadError("Network error while loading parish registry");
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
    if (!editingFam && !editingPar && !editingMin && !editingMem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingFam && !editFamBusy) setEditingFam(null);
        if (editingPar && !editParBusy) setEditingPar(null);
        if (editingMin && !editMinBusy) setEditingMin(null);
        if (editingMem && !editMemBusy) setEditingMem(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    editingFam,
    editFamBusy,
    editingPar,
    editParBusy,
    editingMin,
    editMinBusy,
    editingMem,
    editMemBusy,
  ]);

  async function addParishioner(e: React.FormEvent) {
    e.preventDefault();
    if (savingParishioner) return;
    setParishionerError(null);
    setParishionerNotice(null);
    setSavingParishioner(true);
    try {
      let resolvedFamilyId: string | null = existingFamilyId || null;
      if (!resolvedFamilyId && familyName.trim()) {
        const fRes = await fetch("/api/admin/registry/families", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ familyName: familyName.trim() }),
        });
        if (fRes.status === 401) {
          router.push("/admin/login");
          return;
        }
        const fJson = (await fRes.json().catch(() => ({}))) as {
          error?: string;
          family?: { id: string };
        };
        if (!fRes.ok || !fJson.family) {
          const msg = fJson.error ?? "Failed to create family household";
          setParishionerError(msg);
          toast.error(msg);
          return;
        }
        resolvedFamilyId = fJson.family.id;
      }

      const pRes = await fetch("/api/admin/registry/parishioners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: resolvedFamilyId,
          firstName,
          lastName,
          email: email.trim() || null,
          phone: phone.trim() || null,
          householdRole: householdRole.trim() || null,
        }),
      });
      if (pRes.status === 401) {
        router.push("/admin/login");
        return;
      }
      const pJson = (await pRes.json().catch(() => ({}))) as { error?: string };
      if (!pRes.ok) {
        const msg = pJson.error ?? "Failed to save parishioner profile";
        setParishionerError(msg);
        toast.error(msg);
        return;
      }

      setFirstName("");
      setLastName("");
      setFamilyName("");
      setExistingFamilyId("");
      setEmail("");
      setPhone("");
      setHouseholdRole("");
      setParishionerNotice("Parishioner profile recorded.");
      toast.success("Parishioner profile recorded.");
      await load();
    } catch {
      const msg = "Network error while saving parishioner";
      setParishionerError(msg);
      toast.error(msg);
    } finally {
      setSavingParishioner(false);
    }
  }

  async function addStandaloneFamily(e: React.FormEvent) {
    e.preventDefault();
    if (savingFamily) return;
    setFamilyError(null);
    setFamilyNotice(null);
    setSavingFamily(true);
    try {
      const res = await fetch("/api/admin/registry/families", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyName: newFamName,
          barangayZone: newFamZone.trim() || null,
          primaryPhone: newFamPhone.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to add family";
        setFamilyError(msg);
        toast.error(msg);
        return;
      }
      setNewFamName("");
      setNewFamZone("");
      setNewFamPhone("");
      setFamilyNotice("Family household added.");
      toast.success("Family household added.");
      await load();
    } catch {
      const msg = "Network error while adding family";
      setFamilyError(msg);
      toast.error(msg);
    } finally {
      setSavingFamily(false);
    }
  }

  async function addMinistry(e: React.FormEvent) {
    e.preventDefault();
    if (savingMinistry) return;
    setMinistryError(null);
    setMinistryNotice(null);
    setSavingMinistry(true);
    try {
      const res = await fetch("/api/admin/registry/ministries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "MINISTRY",
          name: ministryName,
          category: ministryCategory,
          description: ministryDesc.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to add ministry";
        setMinistryError(msg);
        toast.error(msg);
        return;
      }
      setMinistryName("");
      setMinistryDesc("");
      setMinistryNotice("Parish ministry added.");
      toast.success("Parish ministry added.");
      await load();
    } catch {
      const msg = "Network error while adding ministry";
      setMinistryError(msg);
      toast.error(msg);
    } finally {
      setSavingMinistry(false);
    }
  }

  async function assignMembership(e: React.FormEvent) {
    e.preventDefault();
    if (savingMembership) return;
    setMembershipError(null);
    setMembershipNotice(null);
    setSavingMembership(true);
    try {
      const res = await fetch("/api/admin/registry/ministries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "MEMBERSHIP",
          ministryId: memMinistryId,
          parishionerId: memParishionerId,
          roleTitle: memRoleTitle.trim() || null,
          joinedDate: memJoinedDate.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to assign ministry member";
        setMembershipError(msg);
        toast.error(msg);
        return;
      }
      setMemRoleTitle("");
      setMembershipNotice("Parishioner assigned to ministry.");
      toast.success("Parishioner assigned to ministry.");
      await load();
    } catch {
      const msg = "Network error while assigning ministry member";
      setMembershipError(msg);
      toast.error(msg);
    } finally {
      setSavingMembership(false);
    }
  }

  async function submitEditFamily(e: React.FormEvent) {
    e.preventDefault();
    if (!editingFam || editFamBusy) return;
    setEditFamBusy(true);
    setEditFamError(null);
    try {
      const res = await fetch(`/api/admin/registry/families/${editingFam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyName: editFamName,
          barangayZone: editFamZone.trim() || null,
          primaryPhone: editFamPhone.trim() || null,
          primaryEmail: editFamEmail.trim() || null,
          address: editFamAddress.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update family";
        setEditFamError(msg);
        toast.error(msg);
        return;
      }
      setEditingFam(null);
      setFamilyError(null);
      setFamilyNotice("Family household updated.");
      toast.success("Family household updated.");
      await load();
    } catch {
      const msg = "Network error while updating family";
      setEditFamError(msg);
      toast.error(msg);
    } finally {
      setEditFamBusy(false);
    }
  }

  async function submitEditParishioner(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPar || editParBusy) return;
    setEditParBusy(true);
    setEditParError(null);
    try {
      const res = await fetch(`/api/admin/registry/parishioners/${editingPar.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: editParFamilyId || null,
          firstName: editParFirst,
          lastName: editParLast,
          email: editParEmail.trim() || null,
          phone: editParPhone.trim() || null,
          householdRole: editParRole.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update parishioner";
        setEditParError(msg);
        toast.error(msg);
        return;
      }
      setEditingPar(null);
      setDirectoryNotice("Parishioner profile updated.");
      toast.success("Parishioner profile updated.");
      await load();
    } catch {
      const msg = "Network error while updating parishioner";
      setEditParError(msg);
      toast.error(msg);
    } finally {
      setEditParBusy(false);
    }
  }

  async function submitEditMinistry(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMin || editMinBusy) return;
    setEditMinBusy(true);
    setEditMinError(null);
    try {
      const res = await fetch(`/api/admin/registry/ministries/${editingMin.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editMinName,
          category: editMinCat,
          description: editMinDesc.trim() || null,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update ministry";
        setEditMinError(msg);
        toast.error(msg);
        return;
      }
      setEditingMin(null);
      setMinistryError(null);
      setMinistryNotice("Ministry updated.");
      toast.success("Ministry updated.");
      await load();
    } catch {
      const msg = "Network error while updating ministry";
      setEditMinError(msg);
      toast.error(msg);
    } finally {
      setEditMinBusy(false);
    }
  }

  async function submitEditMembership(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMem || editMemBusy) return;
    setEditMemBusy(true);
    setEditMemError(null);
    try {
      const res = await fetch(`/api/admin/registry/memberships/${editingMem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleTitle: editMemRole.trim() || null,
          joinedDate: editMemJoined.trim() || null,
          status: editMemStatus,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update membership";
        setEditMemError(msg);
        toast.error(msg);
        return;
      }
      setEditingMem(null);
      setMembershipError(null);
      setMembershipNotice("Ministry membership updated.");
      toast.success("Ministry membership updated.");
      await load();
    } catch {
      const msg = "Network error while updating membership";
      setEditMemError(msg);
      toast.error(msg);
    } finally {
      setEditMemBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      let res: Response;
      let msg = "";
      let scope: "fam" | "par" | "min" | "mem" = "mem";

      if (confirmState.kind === "DELETE_FAMILY") {
        scope = "fam";
        res = await fetch(`/api/admin/registry/families/${confirmState.fam.id}`, {
          method: "DELETE",
        });
        msg = `Family "${confirmState.fam.familyName}" deleted.`;
      } else if (confirmState.kind === "TOGGLE_PARISHIONER") {
        scope = "par";
        const nextActive = !confirmState.par.isActive;
        res = await fetch(`/api/admin/registry/parishioners/${confirmState.par.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextActive }),
        });
        msg = `Parishioner ${confirmState.par.lastName}, ${confirmState.par.firstName} ${nextActive ? "enabled" : "disabled"}.`;
      } else if (confirmState.kind === "DELETE_PARISHIONER") {
        scope = "par";
        res = await fetch(`/api/admin/registry/parishioners/${confirmState.par.id}`, {
          method: "DELETE",
        });
        msg = `Parishioner ${confirmState.par.lastName}, ${confirmState.par.firstName} deleted.`;
      } else if (confirmState.kind === "TOGGLE_MINISTRY") {
        scope = "min";
        const nextActive = !confirmState.min.isActive;
        res = await fetch(`/api/admin/registry/ministries/${confirmState.min.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextActive }),
        });
        msg = `Ministry "${confirmState.min.name}" ${nextActive ? "enabled" : "disabled"}.`;
      } else if (confirmState.kind === "DELETE_MINISTRY") {
        scope = "min";
        res = await fetch(`/api/admin/registry/ministries/${confirmState.min.id}`, {
          method: "DELETE",
        });
        msg = `Ministry "${confirmState.min.name}" deleted.`;
      } else {
        res = await fetch(`/api/admin/registry/memberships/${confirmState.mem.id}`, {
          method: "DELETE",
        });
        msg = "Ministry membership removed.";
      }

      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const errMsg = data.error ?? "Action failed";
        setConfirmError(errMsg);
        toast.error(errMsg);
        return;
      }
      setConfirmState(null);
      if (scope === "fam") {
        setFamilyError(null);
        setFamilyNotice(msg);
      } else if (scope === "par") {
        setDirectoryNotice(msg);
      } else if (scope === "min") {
        setMinistryError(null);
        setMinistryNotice(msg);
      } else {
        setMembershipError(null);
        setMembershipNotice(msg);
      }
      toast.success(msg);
      await load();
    } catch {
      const errMsg = "Network error while performing action";
      setConfirmError(errMsg);
      toast.error(errMsg);
    } finally {
      setConfirmBusy(false);
    }
  }

  const activeMinistries = ministries.filter((m) => m.isActive);
  const activeParishioners = parishioners.filter((p) => p.isActive);

  let dialogTitle = "";
  let dialogDesc = "";
  let dialogConfirm = "Confirm";
  let dialogTone: "danger" | "primary" = "danger";

  if (confirmState?.kind === "DELETE_FAMILY") {
    dialogTitle = "Delete Family Household";
    dialogDesc = `Delete family "${confirmState.fam.familyName}"? Families with linked parishioners cannot be deleted.`;
    dialogConfirm = "Confirm Deletion";
  } else if (confirmState?.kind === "TOGGLE_PARISHIONER") {
    dialogTitle = confirmState.par.isActive ? "Disable Parishioner Profile" : "Enable Parishioner Profile";
    dialogDesc = confirmState.par.isActive
      ? `Disable ${confirmState.par.lastName}, ${confirmState.par.firstName} from active ministry assignments?`
      : `Re-enable ${confirmState.par.lastName}, ${confirmState.par.firstName}?`;
    dialogConfirm = confirmState.par.isActive ? "Confirm Disable" : "Confirm Enable";
    dialogTone = confirmState.par.isActive ? "danger" : "primary";
  } else if (confirmState?.kind === "DELETE_PARISHIONER") {
    dialogTitle = "Delete Parishioner Profile";
    dialogDesc = `Permanently delete ${confirmState.par.lastName}, ${confirmState.par.firstName}? Profiles linked to ministries, donations, pledges, or registers cannot be deleted.`;
    dialogConfirm = "Confirm Deletion";
  } else if (confirmState?.kind === "TOGGLE_MINISTRY") {
    dialogTitle = confirmState.min.isActive ? "Disable Ministry" : "Enable Ministry";
    dialogDesc = confirmState.min.isActive
      ? `Disable "${confirmState.min.name}" from new assignments and bookings?`
      : `Re-enable "${confirmState.min.name}"?`;
    dialogConfirm = confirmState.min.isActive ? "Confirm Disable" : "Confirm Enable";
    dialogTone = confirmState.min.isActive ? "danger" : "primary";
  } else if (confirmState?.kind === "DELETE_MINISTRY") {
    dialogTitle = "Delete Parish Ministry";
    dialogDesc = `Permanently delete "${confirmState.min.name}"? Ministries referenced by staff, members, events, or reservations cannot be deleted.`;
    dialogConfirm = "Confirm Deletion";
  } else if (confirmState?.kind === "REMOVE_MEMBERSHIP") {
    dialogTitle = "Remove Ministry Member";
    dialogDesc = `Remove ${confirmState.mem.parishionerLastName ?? ""}, ${confirmState.mem.parishionerFirstName ?? ""} from ${confirmState.mem.ministryName ?? "this ministry"}?`;
    dialogConfirm = "Confirm Removal";
  }

  return (
    <div className="space-y-8">
      {loadError && (
        <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
          {loadError}
        </p>
      )}

      <div className="grid gap-8 lg:grid-cols-2">
        <Card eyebrow="Community Directory" title="Add Parishioner / Family">
          {canManage ? (
            <form onSubmit={addParishioner} className="space-y-4 text-sm">
              <div>
                <label htmlFor="par-existing-family" className="mb-1 block text-xs font-medium text-ink">
                  Link Existing Family (optional)
                </label>
                <select
                  id="par-existing-family"
                  value={existingFamilyId}
                  onChange={(e) => setExistingFamilyId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="">None / Create new household below</option>
                  {families.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.familyName}
                    </option>
                  ))}
                </select>
              </div>
              {!existingFamilyId && (
                <div>
                  <label htmlFor="par-new-family" className="mb-1 block text-xs font-medium text-ink">
                    New Family Household Name (optional)
                  </label>
                  <input
                    id="par-new-family"
                    type="text"
                    placeholder="Family Household Name (optional)"
                    value={familyName}
                    onChange={(e) => setFamilyName(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="par-first" className="mb-1 block text-xs font-medium text-ink">
                    First Name
                  </label>
                  <input
                    id="par-first"
                    type="text"
                    required
                    placeholder="First Name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="par-last" className="mb-1 block text-xs font-medium text-ink">
                    Last Name
                  </label>
                  <input
                    id="par-last"
                    type="text"
                    required
                    placeholder="Last Name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="par-email" className="mb-1 block text-xs font-medium text-ink">
                    Email (optional)
                  </label>
                  <input
                    id="par-email"
                    type="email"
                    placeholder="member@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="par-phone" className="mb-1 block text-xs font-medium text-ink">
                    Phone (optional)
                  </label>
                  <input
                    id="par-phone"
                    type="tel"
                    placeholder="+63 917 000 0000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="par-role" className="mb-1 block text-xs font-medium text-ink">
                  Household Role (optional)
                </label>
                <input
                  id="par-role"
                  type="text"
                  placeholder="Head / Spouse / Child"
                  value={householdRole}
                  onChange={(e) => setHouseholdRole(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <button
                type="submit"
                disabled={savingParishioner}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-umber px-6 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
              >
                {savingParishioner && <Spinner className="h-3.5 w-3.5" />}
                {savingParishioner ? "Saving..." : "Save Parishioner"}
              </button>
            </form>
          ) : (
            <p className="text-xs text-muted-stone">
              Only parish administrators and secretaries may register new households.
            </p>
          )}
          {(parishionerError || parishionerNotice) && (
            <div className="mt-4 space-y-2">
              {parishionerError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
                  {parishionerError}
                </p>
              )}
              {parishionerNotice && (
                <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-sm text-olive">
                  {parishionerNotice}
                </p>
              )}
            </div>
          )}
        </Card>

        <Card eyebrow="Liturgical & Pastoral Groups" title="Parish Ministries">
          {canManage && (
            <form onSubmit={addMinistry} className="mb-4 grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <label htmlFor="min-name" className="mb-1 block text-xs font-medium text-ink">
                  Ministry Name
                </label>
                <input
                  id="min-name"
                  type="text"
                  required
                  minLength={2}
                  placeholder="Ministry Name"
                  value={ministryName}
                  onChange={(e) => setMinistryName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="min-category" className="mb-1 block text-xs font-medium text-ink">
                  Category
                </label>
                <select
                  id="min-category"
                  value={ministryCategory}
                  onChange={(e) => setMinistryCategory(e.target.value as MinistryRow["category"])}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="LITURGICAL">Liturgical</option>
                  <option value="SOCIAL_ACTION">Social Action</option>
                  <option value="YOUTH">Youth</option>
                  <option value="FORMATION">Formation</option>
                  <option value="FINANCE_ADMIN">Finance / Admin</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingMinistry}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-ink px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-ink-secondary disabled:opacity-60"
                >
                  {savingMinistry && <Spinner className="h-3.5 w-3.5" />}
                  {savingMinistry ? "Adding..." : "Add Ministry"}
                </button>
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="min-desc" className="mb-1 block text-xs font-medium text-ink">
                  Ministry Description (optional)
                </label>
                <input
                  id="min-desc"
                  type="text"
                  placeholder="Brief scope of ministry"
                  value={ministryDesc}
                  onChange={(e) => setMinistryDesc(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2"
                />
              </div>
            </form>
          )}
          {(ministryError || ministryNotice) && (
            <div className="mb-4 space-y-2">
              {ministryError && (
                <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
                  {ministryError}
                </p>
              )}
              {ministryNotice && (
                <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-sm text-olive">
                  {ministryNotice}
                </p>
              )}
            </div>
          )}
          {refreshing && !loading && (
            <div className="mb-3 flex justify-end">
              <InlineRefreshBadge label="Refreshing ministries..." />
            </div>
          )}
          {loading ? (
            <SectionLoader label="Loading ministries..." rows={3} />
          ) : (
            <ul className="divide-y divide-parchment text-sm">
            {ministries.length === 0 ? (
              <li className="py-6 text-center text-xs text-muted-stone">
                No ministries added yet.
              </li>
            ) : (
              ministries.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex flex-wrap items-center gap-2 text-ink">
                    <span className="font-medium">{m.name}</span>
                    <span className="text-xs text-muted-stone">({m.category})</span>
                    <StatusBadge status={m.isActive ? "ACTIVE" : "INACTIVE"} />
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditMinName(m.name);
                          setEditMinCat(m.category);
                          setEditMinDesc(m.description ?? "");
                          setEditMinError(null);
                          setEditingMin(m);
                        }}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setConfirmState({ kind: "TOGGLE_MINISTRY", min: m });
                        }}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-brass-deep px-3 py-1 text-xs font-semibold text-walnut-ink hover:opacity-90"
                      >
                        {m.isActive ? "Disable" : "Enable"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setConfirmState({ kind: "DELETE_MINISTRY", min: m });
                        }}
                        className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
          )}
        </Card>
      </div>

      <Card eyebrow="Households" title="Registered Families">
        {canManage && (
          <form onSubmit={addStandaloneFamily} className="mb-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="fam-name" className="mb-1 block text-xs font-medium text-ink">
                Household Name
              </label>
              <input
                id="fam-name"
                type="text"
                required
                minLength={2}
                placeholder="Household Surname / Title"
                value={newFamName}
                onChange={(e) => setNewFamName(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="fam-zone" className="mb-1 block text-xs font-medium text-ink">
                Barangay / Zone (optional)
              </label>
              <input
                id="fam-zone"
                type="text"
                placeholder="Barangay Damayan"
                value={newFamZone}
                onChange={(e) => setNewFamZone(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="fam-phone" className="mb-1 block text-xs font-medium text-ink">
                Primary Phone (optional)
              </label>
              <input
                id="fam-phone"
                type="tel"
                placeholder="+63 917 000 0000"
                value={newFamPhone}
                onChange={(e) => setNewFamPhone(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingFamily}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
              >
                {savingFamily && <Spinner className="h-3.5 w-3.5" />}
                {savingFamily ? "Adding..." : "Add Family"}
              </button>
            </div>
          </form>
        )}

        {(familyError || familyNotice) && (
          <div className="mb-4 space-y-2">
            {familyError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
                {familyError}
              </p>
            )}
            {familyNotice && (
              <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-sm text-olive">
                {familyNotice}
              </p>
            )}
          </div>
        )}

        {refreshing && !loading && (
          <div className="mb-3 flex justify-end">
            <InlineRefreshBadge label="Refreshing households..." />
          </div>
        )}

        {loading ? (
          <SectionLoader label="Loading households..." rows={3} />
        ) : (
          <ul className="divide-y divide-parchment text-sm">
          {families.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No families registered yet.
            </li>
          ) : (
            families.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 text-ink">
                  <strong className="font-medium">{f.familyName}</strong>
                  <span className="text-xs text-muted-stone">
                    {f.barangayZone ? ` · ${f.barangayZone}` : ""}
                    {f.primaryPhone ? ` · ${f.primaryPhone}` : ""}
                    {f.primaryEmail ? ` · ${f.primaryEmail}` : ""}
                  </span>
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditFamName(f.familyName);
                        setEditFamZone(f.barangayZone ?? "");
                        setEditFamPhone(f.primaryPhone ?? "");
                        setEditFamEmail(f.primaryEmail ?? "");
                        setEditFamAddress(f.address ?? "");
                        setEditFamError(null);
                        setEditingFam(f);
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                    >
                      Edit Family
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "DELETE_FAMILY", fam: f });
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                    >
                      Delete Family
                    </button>
                  </div>
                )}
              </li>
            ))
          )}
        </ul>
        )}
      </Card>

      <Card eyebrow="Registered Households" title="Parishioner Directory">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveQuery(parSearch);
          }}
          className="mb-5 flex flex-wrap items-end gap-3 text-sm"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="par-search" className="mb-1 block text-xs font-medium text-ink">
              Search Parishioners
            </label>
            <input
              id="par-search"
              type="search"
              placeholder="Search by name, email, or phone..."
              value={parSearch}
              onChange={(e) => setParSearch(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex min-h-6 items-center gap-2 whitespace-nowrap rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
          >
            {searching && <Spinner className="h-3.5 w-3.5" />}
            Search
          </button>
          {activeQuery && (
            <button
              type="button"
              onClick={() => {
                setParSearch("");
                setActiveQuery("");
              }}
              className="min-h-6 whitespace-nowrap rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
            >
              Clear
            </button>
          )}
        </form>

        {directoryNotice && (
          <p role="status" className="mb-4 rounded-xl border border-olive/30 bg-olive-wash p-3 text-sm text-olive">
            {directoryNotice}
          </p>
        )}

        {refreshing && !loading && !searching && (
          <div className="mb-3 flex justify-end">
            <InlineRefreshBadge label="Refreshing directory..." />
          </div>
        )}

        {(loading || searching) ? (
          <SectionLoader label={searching ? "Searching parishioners..." : "Loading parishioner directory..."} rows={4} />
        ) : (
        <ul className="divide-y divide-parchment text-sm">
          {parishioners.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No parishioner records found.
            </li>
          ) : (
            parishioners.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex flex-wrap items-center gap-2 text-ink">
                  <span className="font-medium">
                    {p.lastName}, {p.firstName}
                  </span>
                  {p.householdRole ? (
                    <span className="text-xs text-muted-stone">({p.householdRole})</span>
                  ) : null}
                  {p.email ? (
                    <span className="text-xs text-muted-stone"> · {p.email}</span>
                  ) : null}
                  {p.phone ? (
                    <span className="text-xs text-muted-stone"> · {p.phone}</span>
                  ) : null}
                  <StatusBadge status={p.isActive ? "ACTIVE" : "INACTIVE"} />
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditParFamilyId(p.familyId ?? "");
                        setEditParFirst(p.firstName);
                        setEditParLast(p.lastName);
                        setEditParEmail(p.email ?? "");
                        setEditParPhone(p.phone ?? "");
                        setEditParRole(p.householdRole ?? "");
                        setEditParError(null);
                        setEditingPar(p);
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "TOGGLE_PARISHIONER", par: p });
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full bg-brass-deep px-3 py-1 text-xs font-semibold text-walnut-ink hover:opacity-90"
                    >
                      {p.isActive ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "DELETE_PARISHIONER", par: p });
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </li>
            ))
          )}
        </ul>
        )}
      </Card>

      <Card eyebrow="Volunteer Roster" title="Ministry Memberships & Roster">
        {(canManage || canManageOwn) && (
          <form onSubmit={assignMembership} className="mb-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="mem-ministry" className="mb-1 block text-xs font-medium text-ink">
                Ministry
              </label>
              <select
                id="mem-ministry"
                required
                value={memMinistryId}
                onChange={(e) => setMemMinistryId(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                {activeMinistries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mem-parishioner" className="mb-1 block text-xs font-medium text-ink">
                Parishioner
              </label>
              <select
                id="mem-parishioner"
                required
                value={memParishionerId}
                onChange={(e) => setMemParishionerId(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              >
                {activeParishioners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.lastName}, {p.firstName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mem-role" className="mb-1 block text-xs font-medium text-ink">
                Role Title (optional)
              </label>
              <input
                id="mem-role"
                type="text"
                placeholder="Lector / Usher / Coordinator"
                value={memRoleTitle}
                onChange={(e) => setMemRoleTitle(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="mem-joined" className="mb-1 block text-xs font-medium text-ink">
                Joined Date
              </label>
              <input
                id="mem-joined"
                type="date"
                value={memJoinedDate}
                onChange={(e) => setMemJoinedDate(e.target.value)}
                className="w-full rounded-xl border px-3.5 py-2.5"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingMembership || activeMinistries.length === 0 || activeParishioners.length === 0}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-umber px-5 py-2.5 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
              >
                {savingMembership && <Spinner className="h-3.5 w-3.5" />}
                {savingMembership ? "Assigning..." : "Assign Member"}
              </button>
            </div>
          </form>
        )}

        {(membershipError || membershipNotice) && (
          <div className="mb-4 space-y-2">
            {membershipError && (
              <p role="alert" className="rounded-xl border border-crimson/25 bg-crimson-wash p-3 text-sm text-crimson-deep">
                {membershipError}
              </p>
            )}
            {membershipNotice && (
              <p role="status" className="rounded-xl border border-olive/30 bg-olive-wash p-3 text-sm text-olive">
                {membershipNotice}
              </p>
            )}
          </div>
        )}

        {refreshing && !loading && (
          <div className="mb-3 flex justify-end">
            <InlineRefreshBadge label="Refreshing roster..." />
          </div>
        )}

        {loading ? (
          <SectionLoader label="Loading ministry memberships..." rows={3} />
        ) : (
        <ul className="divide-y divide-parchment text-sm">
          {memberships.length === 0 ? (
            <li className="py-6 text-center text-xs text-muted-stone">
              No ministry memberships recorded yet.
            </li>
          ) : (
            memberships.map((mem) => (
              <li key={mem.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex flex-wrap items-center gap-2 text-ink">
                  <strong className="font-medium">
                    {mem.parishionerLastName ?? ""}, {mem.parishionerFirstName ?? ""}
                  </strong>
                  <span className="text-xs text-muted-stone">
                    · {mem.ministryName ?? "Ministry"}
                    {mem.roleTitle ? ` · ${mem.roleTitle}` : ""}
                    {mem.joinedDate ? ` · Since ${mem.joinedDate}` : ""}
                  </span>
                  <StatusBadge status={mem.status} />
                </div>
                {(canManage || canManageOwn) && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditMemRole(mem.roleTitle ?? "");
                        setEditMemJoined(mem.joinedDate ?? "");
                        setEditMemStatus(mem.status);
                        setEditMemError(null);
                        setEditingMem(mem);
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-chiseled bg-paper px-3 py-1 text-xs font-semibold text-ink hover:bg-travertine"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({ kind: "REMOVE_MEMBERSHIP", mem });
                      }}
                      className="inline-flex min-h-6 items-center whitespace-nowrap rounded-full border border-crimson/35 bg-paper px-3 py-1 text-xs font-semibold text-crimson-deep hover:bg-crimson-wash"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </li>
            ))
          )}
        </ul>
        )}
      </Card>

      {editingFam && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editFamBusy) setEditingFam(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-fam-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-fam-title" className="font-serif text-xl font-normal text-ink">
              Edit Family Household
            </h2>
            <form onSubmit={submitEditFamily} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-fam-name" className="mb-1 block text-xs font-medium text-ink">
                  Family Name
                </label>
                <input
                  id="edit-fam-name"
                  type="text"
                  required
                  minLength={2}
                  value={editFamName}
                  onChange={(e) => setEditFamName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-fam-zone" className="mb-1 block text-xs font-medium text-ink">
                    Barangay / Zone
                  </label>
                  <input
                    id="edit-fam-zone"
                    type="text"
                    value={editFamZone}
                    onChange={(e) => setEditFamZone(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fam-phone" className="mb-1 block text-xs font-medium text-ink">
                    Primary Phone
                  </label>
                  <input
                    id="edit-fam-phone"
                    type="tel"
                    value={editFamPhone}
                    onChange={(e) => setEditFamPhone(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="edit-fam-email" className="mb-1 block text-xs font-medium text-ink">
                  Primary Email
                </label>
                <input
                  id="edit-fam-email"
                  type="email"
                  value={editFamEmail}
                  onChange={(e) => setEditFamEmail(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="edit-fam-address" className="mb-1 block text-xs font-medium text-ink">
                  Address
                </label>
                <input
                  id="edit-fam-address"
                  type="text"
                  value={editFamAddress}
                  onChange={(e) => setEditFamAddress(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {editFamError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {editFamError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editFamBusy}
                  onClick={() => setEditingFam(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editFamBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {editFamBusy && <Spinner className="h-3.5 w-3.5" />}
                  {editFamBusy ? "Saving..." : "Save Family"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingPar && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editParBusy) setEditingPar(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-par-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-par-title" className="font-serif text-xl font-normal text-ink">
              Edit Parishioner Profile
            </h2>
            <form onSubmit={submitEditParishioner} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-par-family" className="mb-1 block text-xs font-medium text-ink">
                  Family Household
                </label>
                <select
                  id="edit-par-family"
                  value={editParFamilyId}
                  onChange={(e) => setEditParFamilyId(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="">No household assigned</option>
                  {families.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.familyName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-par-first" className="mb-1 block text-xs font-medium text-ink">
                    First Name
                  </label>
                  <input
                    id="edit-par-first"
                    type="text"
                    required
                    value={editParFirst}
                    onChange={(e) => setEditParFirst(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="edit-par-last" className="mb-1 block text-xs font-medium text-ink">
                    Last Name
                  </label>
                  <input
                    id="edit-par-last"
                    type="text"
                    required
                    value={editParLast}
                    onChange={(e) => setEditParLast(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-par-email" className="mb-1 block text-xs font-medium text-ink">
                    Email
                  </label>
                  <input
                    id="edit-par-email"
                    type="email"
                    value={editParEmail}
                    onChange={(e) => setEditParEmail(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="edit-par-phone" className="mb-1 block text-xs font-medium text-ink">
                    Phone
                  </label>
                  <input
                    id="edit-par-phone"
                    type="tel"
                    value={editParPhone}
                    onChange={(e) => setEditParPhone(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="edit-par-role" className="mb-1 block text-xs font-medium text-ink">
                  Household Role
                </label>
                <input
                  id="edit-par-role"
                  type="text"
                  value={editParRole}
                  onChange={(e) => setEditParRole(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {editParError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {editParError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editParBusy}
                  onClick={() => setEditingPar(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editParBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {editParBusy && <Spinner className="h-3.5 w-3.5" />}
                  {editParBusy ? "Saving..." : "Save Parishioner Profile"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingMin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editMinBusy) setEditingMin(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-min-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-min-title" className="font-serif text-xl font-normal text-ink">
              Edit Parish Ministry
            </h2>
            <form onSubmit={submitEditMinistry} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-min-name" className="mb-1 block text-xs font-medium text-ink">
                  Ministry Name
                </label>
                <input
                  id="edit-min-name"
                  type="text"
                  required
                  minLength={2}
                  value={editMinName}
                  onChange={(e) => setEditMinName(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div>
                <label htmlFor="edit-min-cat" className="mb-1 block text-xs font-medium text-ink">
                  Category
                </label>
                <select
                  id="edit-min-cat"
                  value={editMinCat}
                  onChange={(e) => setEditMinCat(e.target.value as MinistryRow["category"])}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                >
                  <option value="LITURGICAL">Liturgical</option>
                  <option value="SOCIAL_ACTION">Social Action</option>
                  <option value="YOUTH">Youth</option>
                  <option value="FORMATION">Formation</option>
                  <option value="FINANCE_ADMIN">Finance / Admin</option>
                </select>
              </div>
              <div>
                <label htmlFor="edit-min-desc" className="mb-1 block text-xs font-medium text-ink">
                  Description
                </label>
                <textarea
                  id="edit-min-desc"
                  rows={2}
                  value={editMinDesc}
                  onChange={(e) => setEditMinDesc(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>

              {editMinError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {editMinError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editMinBusy}
                  onClick={() => setEditingMin(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editMinBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {editMinBusy && <Spinner className="h-3.5 w-3.5" />}
                  {editMinBusy ? "Saving..." : "Save Ministry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingMem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-xs"
          role="presentation"
          onClick={() => {
            if (!editMemBusy) setEditingMem(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-mem-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-chiseled bg-paper p-6 shadow-xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-mem-title" className="font-serif text-xl font-normal text-ink">
              Edit Ministry Membership
            </h2>
            <p className="mt-1.5 text-xs text-muted-stone">
              {editingMem.parishionerLastName ?? ""}, {editingMem.parishionerFirstName ?? ""} ·{" "}
              {editingMem.ministryName ?? "Ministry"}
            </p>
            <form onSubmit={submitEditMembership} className="mt-5 space-y-4 text-sm">
              <div>
                <label htmlFor="edit-mem-role" className="mb-1 block text-xs font-medium text-ink">
                  Role Title
                </label>
                <input
                  id="edit-mem-role"
                  type="text"
                  value={editMemRole}
                  onChange={(e) => setEditMemRole(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-mem-joined" className="mb-1 block text-xs font-medium text-ink">
                    Joined Date
                  </label>
                  <input
                    id="edit-mem-joined"
                    type="date"
                    value={editMemJoined}
                    onChange={(e) => setEditMemJoined(e.target.value)}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="edit-mem-status" className="mb-1 block text-xs font-medium text-ink">
                    Status
                  </label>
                  <select
                    id="edit-mem-status"
                    value={editMemStatus}
                    onChange={(e) => setEditMemStatus(e.target.value as "ACTIVE" | "INACTIVE")}
                    className="w-full rounded-xl border px-3.5 py-2.5"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              {editMemError && (
                <p
                  role="alert"
                  className="rounded-xl border border-crimson/25 bg-crimson-wash px-3.5 py-2.5 text-xs text-crimson-deep"
                >
                  {editMemError}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={editMemBusy}
                  onClick={() => setEditingMem(null)}
                  className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editMemBusy}
                  className="inline-flex items-center gap-2 rounded-xl bg-umber px-4 py-2 text-xs font-semibold text-walnut-ink hover:bg-umber-hover disabled:opacity-60"
                >
                  {editMemBusy && <Spinner className="h-3.5 w-3.5" />}
                  {editMemBusy ? "Saving..." : "Save Membership"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        title={dialogTitle}
        description={dialogDesc}
        confirmLabel={dialogConfirm}
        tone={dialogTone}
        busy={confirmBusy}
        error={confirmError}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
        onConfirm={executeConfirm}
      />
    </div>
  );
}
