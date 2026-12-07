"use client";

import { useCallback, useEffect, useState } from "react";
import { AccessRestrictedCard } from "@/components/admin/access-restricted-card";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { AdminWorkspaceBar, useWorkspaceSection } from "@/components/admin/workspace-bar";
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
  isValidEmail,
  isValidFlexiblePhone,
  isValidIsoDate,
  omitFieldError,
  parseApiFormError,
} from "@/lib/form-validation";
import { todayPhtDateString } from "@/lib/time-slots";

const REGISTRY_SECTIONS = ["add", "families", "parishioners", "memberships"] as const;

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

interface EligibleMemberOption {
  id: string;
  firstName: string;
  lastName: string;
}

interface RegistryCacheData {
  families: FamilyRow[];
  parishioners: ParishionerRow[];
  eligibleMembers: EligibleMemberOption[];
  ministries: MinistryRow[];
  memberships: MembershipRow[];
  canManage: boolean;
  canManageOwn: boolean;
}

const REGISTRY_CACHE_KEY = "admin:registry";

export default function AdminRegistryPage() {
  const sessionUser = useAdminSession();
  const toast = useToast();
  const canReadRegistry = sessionUser ? hasCapability(sessionUser.role, "registry:read") : false;
  const canManageCap = sessionUser ? hasCapability(sessionUser.role, "registry:manage") : false;
  const canManageOwnCap = sessionUser
    ? hasCapability(sessionUser.role, "registry:own_ministry")
    : false;
  const canAccessPage = canReadRegistry || canManageCap || canManageOwnCap;
  const initialCached = canAccessPage ? getCached<RegistryCacheData>(REGISTRY_CACHE_KEY) : undefined;

  const [families, setFamilies] = useState<FamilyRow[]>(() => initialCached?.families ?? []);
  const [parishioners, setParishioners] = useState<ParishionerRow[]>(
    () => initialCached?.parishioners ?? []
  );
  const [eligibleMembers, setEligibleMembers] = useState<EligibleMemberOption[]>(
    () => initialCached?.eligibleMembers ?? []
  );
  const [ministries, setMinistries] = useState<MinistryRow[]>(
    () => initialCached?.ministries ?? []
  );
  const [memberships, setMemberships] = useState<MembershipRow[]>(
    () => initialCached?.memberships ?? []
  );
  const [canManage, setCanManage] = useState(() => initialCached?.canManage ?? canManageCap);
  const [canManageOwn, setCanManageOwn] = useState(
    () => initialCached?.canManageOwn ?? canManageOwnCap
  );
  const [loading, setLoading] = useState(canAccessPage && !initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, selectSection] = useWorkspaceSection(REGISTRY_SECTIONS);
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
  const [parFieldErrors, setParFieldErrors] = useState<
    FieldErrors<"familyName" | "firstName" | "lastName" | "email" | "phone" | "householdRole">
  >({});

  // Add Ministry form
  const [ministryName, setMinistryName] = useState("");
  const [ministryCategory, setMinistryCategory] =
    useState<MinistryRow["category"]>("LITURGICAL");
  const [ministryDesc, setMinistryDesc] = useState("");
  const [savingMinistry, setSavingMinistry] = useState(false);
  const [minFieldErrors, setMinFieldErrors] = useState<FieldErrors<"name" | "description">>({});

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
  const [memFieldErrors, setMemFieldErrors] = useState<
    FieldErrors<"ministryId" | "parishionerId" | "roleTitle" | "joinedDate">
  >({});

  // Standalone Add Family form
  const [newFamName, setNewFamName] = useState("");
  const [newFamZone, setNewFamZone] = useState("");
  const [newFamPhone, setNewFamPhone] = useState("");
  const [savingFamily, setSavingFamily] = useState(false);
  const [famFieldErrors, setFamFieldErrors] = useState<
    FieldErrors<"familyName" | "barangayZone" | "primaryPhone">
  >({});

  // Edit Modals
  const [editingFam, setEditingFam] = useState<FamilyRow | null>(null);
  const [editFamName, setEditFamName] = useState("");
  const [editFamZone, setEditFamZone] = useState("");
  const [editFamPhone, setEditFamPhone] = useState("");
  const [editFamEmail, setEditFamEmail] = useState("");
  const [editFamAddress, setEditFamAddress] = useState("");
  const [editFamBusy, setEditFamBusy] = useState(false);
  const [editFamError, setEditFamError] = useState<string | null>(null);
  const [editFamFieldErrors, setEditFamFieldErrors] = useState<
    FieldErrors<"familyName" | "barangayZone" | "primaryPhone" | "primaryEmail" | "address">
  >({});

  const [editingPar, setEditingPar] = useState<ParishionerRow | null>(null);
  const [editParFamilyId, setEditParFamilyId] = useState("");
  const [editParFirst, setEditParFirst] = useState("");
  const [editParLast, setEditParLast] = useState("");
  const [editParEmail, setEditParEmail] = useState("");
  const [editParPhone, setEditParPhone] = useState("");
  const [editParRole, setEditParRole] = useState("");
  const [editParBusy, setEditParBusy] = useState(false);
  const [editParError, setEditParError] = useState<string | null>(null);
  const [editParFieldErrors, setEditParFieldErrors] = useState<
    FieldErrors<"firstName" | "lastName" | "email" | "phone" | "householdRole">
  >({});

  const [editingMin, setEditingMin] = useState<MinistryRow | null>(null);
  const [editMinName, setEditMinName] = useState("");
  const [editMinCat, setEditMinCat] = useState<MinistryRow["category"]>("LITURGICAL");
  const [editMinDesc, setEditMinDesc] = useState("");
  const [editMinBusy, setEditMinBusy] = useState(false);
  const [editMinError, setEditMinError] = useState<string | null>(null);
  const [editMinFieldErrors, setEditMinFieldErrors] = useState<FieldErrors<"name" | "description">>({});

  const [editingMem, setEditingMem] = useState<MembershipRow | null>(null);
  const [editMemRole, setEditMemRole] = useState("");
  const [editMemJoined, setEditMemJoined] = useState("");
  const [editMemStatus, setEditMemStatus] = useState<"ACTIVE" | "INACTIVE">("ACTIVE");
  const [editMemBusy, setEditMemBusy] = useState(false);
  const [editMemError, setEditMemError] = useState<string | null>(null);
  const [editMemFieldErrors, setEditMemFieldErrors] = useState<
    FieldErrors<"roleTitle" | "joinedDate">
  >({});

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
    async (query: string = activeQuery, signal?: AbortSignal) => {
      if (!canAccessPage) {
        setLoading(false);
        setRefreshing(false);
        setSearching(false);
        return;
      }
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
        const [pRes, mRes, fRes, lookupRes] = await Promise.all([
          fetch(pUrl, { signal }),
          fetch("/api/admin/registry/ministries", { signal }),
          canReadRegistry ? fetch("/api/admin/registry/families", { signal }) : Promise.resolve(null),
          canManageCap || canManageOwnCap
            ? fetch("/api/admin/registry/parishioners/lookup", { signal })
            : Promise.resolve(null),
        ]);

        if (signal?.aborted) return;

        if (
          pRes.status === 401 ||
          mRes.status === 401 ||
          fRes?.status === 401 ||
          lookupRes?.status === 401
        ) {
          redirectToAdminLogin();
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
        if (fRes && fRes.ok) {
          const fJson = (await fRes.json()) as { families: FamilyRow[] };
          loadedFamilies = fJson.families ?? [];
          setFamilies(loadedFamilies);
        } else if (!canReadRegistry) {
          loadedFamilies = [];
          setFamilies([]);
        }

        const loadedPars = pJson.parishioners ?? [];
        let loadedEligible: EligibleMemberOption[] = loadedPars
          .filter((p) => p.isActive)
          .map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName }));
        if (lookupRes && lookupRes.ok) {
          const lJson = (await lookupRes.json()) as { parishioners?: EligibleMemberOption[] };
          loadedEligible = lJson.parishioners ?? [];
        }

        const loadedMins = mJson.ministries ?? [];
        const loadedMems = mJson.memberships ?? [];
        const resolvedCanManage = Boolean(pJson.canManage ?? mJson.canManage);
        const resolvedCanManageOwn = Boolean(mJson.canManageOwn);

        if (!trimmed) {
          setCached(REGISTRY_CACHE_KEY, {
            families: loadedFamilies,
            parishioners: loadedPars,
            eligibleMembers: loadedEligible,
            ministries: loadedMins,
            memberships: loadedMems,
            canManage: resolvedCanManage,
            canManageOwn: resolvedCanManageOwn,
          });
        }

        setParishioners(loadedPars);
        setEligibleMembers(loadedEligible);
        setMinistries(loadedMins);
        setMemberships(loadedMems);
        setCanManage(resolvedCanManage);
        setCanManageOwn(resolvedCanManageOwn);

        const activeMin = loadedMins.filter((m) => m.isActive);
        setMemMinistryId((prev) =>
          prev && activeMin.some((m) => m.id === prev) ? prev : (activeMin[0]?.id ?? "")
        );
        setMemParishionerId((prev) =>
          prev && loadedEligible.some((p) => p.id === prev) ? prev : (loadedEligible[0]?.id ?? "")
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setLoadError("Network error while loading parish registry");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
          setSearching(false);
        }
      }
    },
    [activeQuery, canAccessPage, canManageCap, canManageOwnCap, canReadRegistry]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(activeQuery, controller.signal);
    return () => controller.abort();
  }, [load, activeQuery]);

  async function addParishioner(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingParishioner) return;
    setParishionerError(null);
    setParishionerNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      "familyName" | "firstName" | "lastName" | "email" | "phone" | "householdRole"
    > = {};

    const resolvedFamilyId = existingFamilyId || null;
    const trimmedNewFamily = familyName.trim();
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const trimmedRole = householdRole.trim();

    if (!resolvedFamilyId && trimmedNewFamily && (trimmedNewFamily.length < 2 || trimmedNewFamily.length > 120)) {
      errors.familyName = "Household name must be 2 to 120 characters.";
    }
    if (trimmedFirst.length < 1 || trimmedFirst.length > 80) {
      errors.firstName = "First name must be 1 to 80 characters.";
    }
    if (trimmedLast.length < 1 || trimmedLast.length > 80) {
      errors.lastName = "Last name must be 1 to 80 characters.";
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }
    if (trimmedPhone && !isValidFlexiblePhone(trimmedPhone)) {
      errors.phone = "Enter a valid phone number (at least 5 digits).";
    }
    if (trimmedRole.length > 60) {
      errors.householdRole = "Household role cannot exceed 60 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setParFieldErrors(errors);
      setParishionerError("Please review the highlighted parishioner fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setParFieldErrors({});
    setSavingParishioner(true);
    try {
      const pRes = await fetch("/api/admin/registry/parishioners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: resolvedFamilyId,
          newFamily: !resolvedFamilyId && trimmedNewFamily ? { familyName: trimmedNewFamily } : null,
          firstName: trimmedFirst,
          lastName: trimmedLast,
          email: trimmedEmail || null,
          phone: trimmedPhone || null,
          householdRole: trimmedRole || null,
        }),
      });
      if (pRes.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const pJson = await pRes.json().catch(() => ({}));
      if (!pRes.ok) {
        const parsed = parseApiFormError<
          "familyName" | "firstName" | "lastName" | "email" | "phone" | "householdRole"
        >(pJson, {
          fallback: "Failed to save parishioner profile",
          fieldMap: {
            familyName: "familyName",
            firstName: "firstName",
            lastName: "lastName",
            email: "email",
            phone: "phone",
            householdRole: "householdRole",
          },
        });
        setParFieldErrors(parsed.fieldErrors);
        setParishionerError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }

      setFirstName("");
      setLastName("");
      setFamilyName("");
      setExistingFamilyId("");
      setEmail("");
      setPhone("");
      setHouseholdRole("");
      setParFieldErrors({});
      setParishionerNotice("Parishioner profile recorded.");
      toast.success("Parishioner profile recorded.");
      invalidateCache(REGISTRY_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while saving parishioner";
      setParishionerError(msg);
      toast.error(msg);
    } finally {
      setSavingParishioner(false);
    }
  }

  async function addStandaloneFamily(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingFamily) return;
    setFamilyError(null);
    setFamilyNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"familyName" | "barangayZone" | "primaryPhone"> = {};
    const trimmedName = newFamName.trim();
    const trimmedZone = newFamZone.trim();
    const trimmedPhone = newFamPhone.trim();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.familyName = "Household name must be 2 to 120 characters.";
    }
    if (trimmedZone.length > 120) {
      errors.barangayZone = "Barangay / zone cannot exceed 120 characters.";
    }
    if (trimmedPhone && !isValidFlexiblePhone(trimmedPhone)) {
      errors.primaryPhone = "Enter a valid phone number (at least 5 digits).";
    }

    if (Object.keys(errors).length > 0) {
      setFamFieldErrors(errors);
      setFamilyError("Please review the highlighted household fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setFamFieldErrors({});
    setSavingFamily(true);
    try {
      const res = await fetch("/api/admin/registry/families", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyName: trimmedName,
          barangayZone: trimmedZone || null,
          primaryPhone: trimmedPhone || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"familyName" | "barangayZone" | "primaryPhone">(data, {
          fallback: "Failed to add family",
          fieldMap: {
            familyName: "familyName",
            barangayZone: "barangayZone",
            primaryPhone: "primaryPhone",
          },
        });
        setFamFieldErrors(parsed.fieldErrors);
        setFamilyError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setNewFamName("");
      setNewFamZone("");
      setNewFamPhone("");
      setFamFieldErrors({});
      setFamilyNotice("Family household added.");
      toast.success("Family household added.");
      invalidateCache(REGISTRY_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while adding family";
      setFamilyError(msg);
      toast.error(msg);
    } finally {
      setSavingFamily(false);
    }
  }

  async function addMinistry(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingMinistry) return;
    setMinistryError(null);
    setMinistryNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"name" | "description"> = {};
    const trimmedName = ministryName.trim();
    const trimmedDesc = ministryDesc.trim();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.name = "Ministry name must be 2 to 120 characters.";
    }
    if (trimmedDesc.length > 500) {
      errors.description = "Description cannot exceed 500 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setMinFieldErrors(errors);
      setMinistryError("Please review the highlighted ministry fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setMinFieldErrors({});
    setSavingMinistry(true);
    try {
      const res = await fetch("/api/admin/registry/ministries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "MINISTRY",
          name: trimmedName,
          category: ministryCategory,
          description: trimmedDesc || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"name" | "description">(data, {
          fallback: "Failed to add ministry",
          fieldMap: { name: "name", description: "description" },
        });
        setMinFieldErrors(parsed.fieldErrors);
        setMinistryError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setMinistryName("");
      setMinistryDesc("");
      setMinFieldErrors({});
      setMinistryNotice("Parish ministry added.");
      toast.success("Parish ministry added.");
      invalidateCache(REGISTRY_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while adding ministry";
      setMinistryError(msg);
      toast.error(msg);
    } finally {
      setSavingMinistry(false);
    }
  }

  async function assignMembership(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingMembership) return;
    setMembershipError(null);
    setMembershipNotice(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"ministryId" | "parishionerId" | "roleTitle" | "joinedDate"> = {};
    const trimmedRole = memRoleTitle.trim();
    const trimmedDate = memJoinedDate.trim();

    if (!memMinistryId) {
      errors.ministryId = "Select an active ministry.";
    }
    if (!memParishionerId) {
      errors.parishionerId = "Select a parishioner.";
    }
    if (trimmedRole.length > 80) {
      errors.roleTitle = "Role title cannot exceed 80 characters.";
    }
    if (trimmedDate && !isValidIsoDate(trimmedDate)) {
      errors.joinedDate = "Enter a valid joined date.";
    }

    if (Object.keys(errors).length > 0) {
      setMemFieldErrors(errors);
      setMembershipError("Please review the highlighted membership fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setMemFieldErrors({});
    setSavingMembership(true);
    try {
      const res = await fetch("/api/admin/registry/ministries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "MEMBERSHIP",
          ministryId: memMinistryId,
          parishionerId: memParishionerId,
          roleTitle: trimmedRole || null,
          joinedDate: trimmedDate || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          "ministryId" | "parishionerId" | "roleTitle" | "joinedDate"
        >(data, {
          fallback: "Failed to assign ministry member",
          fieldMap: {
            ministryId: "ministryId",
            parishionerId: "parishionerId",
            roleTitle: "roleTitle",
            joinedDate: "joinedDate",
          },
        });
        setMemFieldErrors(parsed.fieldErrors);
        setMembershipError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setMemRoleTitle("");
      setMemFieldErrors({});
      setMembershipNotice("Parishioner assigned to ministry.");
      toast.success("Parishioner assigned to ministry.");
      invalidateCache(REGISTRY_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while assigning ministry member";
      setMembershipError(msg);
      toast.error(msg);
    } finally {
      setSavingMembership(false);
    }
  }

  async function submitEditFamily(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingFam || editFamBusy) return;
    setEditFamError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      "familyName" | "barangayZone" | "primaryPhone" | "primaryEmail" | "address"
    > = {};
    const trimmedName = editFamName.trim();
    const trimmedZone = editFamZone.trim();
    const trimmedPhone = editFamPhone.trim();
    const trimmedEmail = editFamEmail.trim();
    const trimmedAddress = editFamAddress.trim();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.familyName = "Family name must be 2 to 120 characters.";
    }
    if (trimmedZone.length > 120) {
      errors.barangayZone = "Barangay / zone cannot exceed 120 characters.";
    }
    if (trimmedPhone && !isValidFlexiblePhone(trimmedPhone)) {
      errors.primaryPhone = "Enter a valid phone number (at least 5 digits).";
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      errors.primaryEmail = "Enter a valid email address.";
    }
    if (trimmedAddress.length > 240) {
      errors.address = "Address cannot exceed 240 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setEditFamFieldErrors(errors);
      setEditFamError("Please review the highlighted household fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditFamFieldErrors({});
    setEditFamBusy(true);
    try {
      const res = await fetch(`/api/admin/registry/families/${editingFam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyName: trimmedName,
          barangayZone: trimmedZone || null,
          primaryPhone: trimmedPhone || null,
          primaryEmail: trimmedEmail || null,
          address: trimmedAddress || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          "familyName" | "barangayZone" | "primaryPhone" | "primaryEmail" | "address"
        >(data, {
          fallback: "Failed to update family",
          fieldMap: {
            familyName: "familyName",
            barangayZone: "barangayZone",
            primaryPhone: "primaryPhone",
            primaryEmail: "primaryEmail",
            address: "address",
          },
        });
        setEditFamFieldErrors(parsed.fieldErrors);
        setEditFamError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditingFam(null);
      setFamilyError(null);
      setFamilyNotice("Family household updated.");
      toast.success("Family household updated.");
      invalidateCache(REGISTRY_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while updating family";
      setEditFamError(msg);
      toast.error(msg);
    } finally {
      setEditFamBusy(false);
    }
  }

  async function submitEditParishioner(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingPar || editParBusy) return;
    setEditParError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<
      "firstName" | "lastName" | "email" | "phone" | "householdRole"
    > = {};
    const trimmedFirst = editParFirst.trim();
    const trimmedLast = editParLast.trim();
    const trimmedEmail = editParEmail.trim();
    const trimmedPhone = editParPhone.trim();
    const trimmedRole = editParRole.trim();

    if (trimmedFirst.length < 1 || trimmedFirst.length > 80) {
      errors.firstName = "First name must be 1 to 80 characters.";
    }
    if (trimmedLast.length < 1 || trimmedLast.length > 80) {
      errors.lastName = "Last name must be 1 to 80 characters.";
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }
    if (trimmedPhone && !isValidFlexiblePhone(trimmedPhone)) {
      errors.phone = "Enter a valid phone number (at least 5 digits).";
    }
    if (trimmedRole.length > 60) {
      errors.householdRole = "Household role cannot exceed 60 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setEditParFieldErrors(errors);
      setEditParError("Please review the highlighted parishioner fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditParFieldErrors({});
    setEditParBusy(true);
    try {
      const res = await fetch(`/api/admin/registry/parishioners/${editingPar.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: editParFamilyId || null,
          firstName: trimmedFirst,
          lastName: trimmedLast,
          email: trimmedEmail || null,
          phone: trimmedPhone || null,
          householdRole: trimmedRole || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<
          "firstName" | "lastName" | "email" | "phone" | "householdRole"
        >(data, {
          fallback: "Failed to update parishioner",
          fieldMap: {
            firstName: "firstName",
            lastName: "lastName",
            email: "email",
            phone: "phone",
            householdRole: "householdRole",
          },
        });
        setEditParFieldErrors(parsed.fieldErrors);
        setEditParError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditingPar(null);
      setDirectoryNotice("Parishioner profile updated.");
      toast.success("Parishioner profile updated.");
      invalidateCache(REGISTRY_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while updating parishioner";
      setEditParError(msg);
      toast.error(msg);
    } finally {
      setEditParBusy(false);
    }
  }

  async function submitEditMinistry(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingMin || editMinBusy) return;
    setEditMinError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"name" | "description"> = {};
    const trimmedName = editMinName.trim();
    const trimmedDesc = editMinDesc.trim();

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.name = "Ministry name must be 2 to 120 characters.";
    }
    if (trimmedDesc.length > 500) {
      errors.description = "Description cannot exceed 500 characters.";
    }

    if (Object.keys(errors).length > 0) {
      setEditMinFieldErrors(errors);
      setEditMinError("Please review the highlighted ministry fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditMinFieldErrors({});
    setEditMinBusy(true);
    try {
      const res = await fetch(`/api/admin/registry/ministries/${editingMin.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          category: editMinCat,
          description: trimmedDesc || null,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"name" | "description">(data, {
          fallback: "Failed to update ministry",
          fieldMap: { name: "name", description: "description" },
        });
        setEditMinFieldErrors(parsed.fieldErrors);
        setEditMinError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditingMin(null);
      setMinistryError(null);
      setMinistryNotice("Ministry updated.");
      toast.success("Ministry updated.");
      invalidateCache(REGISTRY_CACHE_KEY);
      await load();
    } catch {
      const msg = "Network error while updating ministry";
      setEditMinError(msg);
      toast.error(msg);
    } finally {
      setEditMinBusy(false);
    }
  }

  async function submitEditMembership(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingMem || editMemBusy) return;
    setEditMemError(null);

    const formEl = e.currentTarget;
    const errors: FieldErrors<"roleTitle" | "joinedDate"> = {};
    const trimmedRole = editMemRole.trim();
    const trimmedJoined = editMemJoined.trim();

    if (trimmedRole.length > 80) {
      errors.roleTitle = "Role title cannot exceed 80 characters.";
    }
    if (trimmedJoined && !isValidIsoDate(trimmedJoined)) {
      errors.joinedDate = "Enter a valid joined date.";
    }

    if (Object.keys(errors).length > 0) {
      setEditMemFieldErrors(errors);
      setEditMemError("Please review the highlighted membership fields.");
      focusFirstInvalidField(formEl);
      return;
    }

    setEditMemFieldErrors({});
    setEditMemBusy(true);
    try {
      const res = await fetch(`/api/admin/registry/memberships/${editingMem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleTitle: trimmedRole || null,
          joinedDate: trimmedJoined || null,
          status: editMemStatus,
        }),
      });
      if (res.status === 401) {
        redirectToAdminLogin();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parsed = parseApiFormError<"roleTitle" | "joinedDate">(data, {
          fallback: "Failed to update membership",
          fieldMap: { roleTitle: "roleTitle", joinedDate: "joinedDate" },
        });
        setEditMemFieldErrors(parsed.fieldErrors);
        setEditMemError(parsed.formError);
        toast.error(parsed.formError);
        focusFirstInvalidField(formEl);
        return;
      }
      setEditingMem(null);
      setMembershipError(null);
      setMembershipNotice("Ministry membership updated.");
      toast.success("Ministry membership updated.");
      invalidateCache(REGISTRY_CACHE_KEY);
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
        redirectToAdminLogin();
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
      invalidateCache(REGISTRY_CACHE_KEY);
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

  if (!canAccessPage) {
    return (
      <AccessRestrictedCard
        title="Parishioners, Families & Ministries"
        message="Your staff role does not include access to the Parishioner & Ministry Registry."
      />
    );
  }

  return (
    <div className="space-y-8">
      <AdminWorkspaceBar
        eyebrow="Community Directory"
        title="Parishioners, Families & Ministries"
        subtitle="Register parishioners and household records, manage parish ministries, and maintain active volunteer rosters."
        activeSection={activeSection}
        onSelect={selectSection}
        sections={[
          { id: "add", label: "Quick Add", count: ministries.length },
          { id: "families", label: "Families", count: families.length },
          { id: "parishioners", label: "Parishioners", count: parishioners.length },
          { id: "memberships", label: "Ministry Roster", count: memberships.length },
        ]}
      />

      {loadError && <FormAlert tone="error">{loadError}</FormAlert>}

      {(activeSection === "all" || activeSection === "add") && (
      <div className="grid gap-8 lg:grid-cols-2">
        <Card eyebrow="Community Directory" title="Add Parishioner / Family">
          {canManage ? (
            <form noValidate onSubmit={addParishioner} className="space-y-4 text-sm">
              <FormField id="par-existing-family" label="Link Existing Family" optionalLabel="Optional">
                <Select
                  id="par-existing-family"
                  value={existingFamilyId}
                  onChange={(e) => {
                    setExistingFamilyId(e.target.value);
                    if (e.target.value) {
                      setParFieldErrors((prev) => omitFieldError(prev, "familyName"));
                    }
                  }}
                >
                  <option value="">None / Create new household below</option>
                  {families.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.familyName}
                    </option>
                  ))}
                </Select>
              </FormField>
              {!existingFamilyId && (
                <FormField
                  id="par-new-family"
                  label="New Family Household Name"
                  optionalLabel="Optional"
                  error={parFieldErrors.familyName}
                >
                  <Input
                    id="par-new-family"
                    type="text"
                    minLength={2}
                    maxLength={120}
                    placeholder="Family Household Name (optional)"
                    invalid={Boolean(parFieldErrors.familyName)}
                    aria-describedby={getFieldDescribedBy(
                      "par-new-family",
                      parFieldErrors.familyName
                    )}
                    value={familyName}
                    onChange={(e) => {
                      setFamilyName(e.target.value);
                      setParFieldErrors((prev) => omitFieldError(prev, "familyName"));
                    }}
                  />
                </FormField>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="par-first" label="First Name" required error={parFieldErrors.firstName}>
                  <Input
                    id="par-first"
                    type="text"
                    required
                    maxLength={80}
                    placeholder="First Name"
                    invalid={Boolean(parFieldErrors.firstName)}
                    aria-describedby={getFieldDescribedBy("par-first", parFieldErrors.firstName)}
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      setParFieldErrors((prev) => omitFieldError(prev, "firstName"));
                    }}
                  />
                </FormField>
                <FormField id="par-last" label="Last Name" required error={parFieldErrors.lastName}>
                  <Input
                    id="par-last"
                    type="text"
                    required
                    maxLength={80}
                    placeholder="Last Name"
                    invalid={Boolean(parFieldErrors.lastName)}
                    aria-describedby={getFieldDescribedBy("par-last", parFieldErrors.lastName)}
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      setParFieldErrors((prev) => omitFieldError(prev, "lastName"));
                    }}
                  />
                </FormField>
                <FormField
                  id="par-email"
                  label="Email"
                  optionalLabel="Optional"
                  error={parFieldErrors.email}
                >
                  <Input
                    id="par-email"
                    type="email"
                    placeholder="member@example.com"
                    invalid={Boolean(parFieldErrors.email)}
                    aria-describedby={getFieldDescribedBy("par-email", parFieldErrors.email)}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setParFieldErrors((prev) => omitFieldError(prev, "email"));
                    }}
                  />
                </FormField>
                <FormField
                  id="par-phone"
                  label="Phone"
                  optionalLabel="Optional"
                  error={parFieldErrors.phone}
                >
                  <Input
                    id="par-phone"
                    type="tel"
                    maxLength={40}
                    placeholder="+63 917 000 0000"
                    invalid={Boolean(parFieldErrors.phone)}
                    aria-describedby={getFieldDescribedBy("par-phone", parFieldErrors.phone)}
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setParFieldErrors((prev) => omitFieldError(prev, "phone"));
                    }}
                  />
                </FormField>
              </div>
              <FormField
                id="par-role"
                label="Household Role"
                optionalLabel="Optional"
                error={parFieldErrors.householdRole}
              >
                <Input
                  id="par-role"
                  type="text"
                  maxLength={60}
                  placeholder="Head / Spouse / Child"
                  invalid={Boolean(parFieldErrors.householdRole)}
                  aria-describedby={getFieldDescribedBy("par-role", parFieldErrors.householdRole)}
                  value={householdRole}
                  onChange={(e) => {
                    setHouseholdRole(e.target.value);
                    setParFieldErrors((prev) => omitFieldError(prev, "householdRole"));
                  }}
                />
              </FormField>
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
              {parishionerError && <FormAlert tone="error">{parishionerError}</FormAlert>}
              {parishionerNotice && <FormAlert tone="success">{parishionerNotice}</FormAlert>}
            </div>
          )}
        </Card>

        <Card eyebrow="Liturgical & Pastoral Groups" title="Parish Ministries">
          {canManage && (
            <form noValidate onSubmit={addMinistry} className="mb-4 grid gap-4 text-sm sm:grid-cols-2">
              <FormField id="min-name" label="Ministry Name" required error={minFieldErrors.name}>
                <Input
                  id="min-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="Ministry Name"
                  invalid={Boolean(minFieldErrors.name)}
                  aria-describedby={getFieldDescribedBy("min-name", minFieldErrors.name)}
                  value={ministryName}
                  onChange={(e) => {
                    setMinistryName(e.target.value);
                    setMinFieldErrors((prev) => omitFieldError(prev, "name"));
                  }}
                />
              </FormField>
              <FormField id="min-category" label="Category">
                <Select
                  id="min-category"
                  value={ministryCategory}
                  onChange={(e) => setMinistryCategory(e.target.value as MinistryRow["category"])}
                >
                  <option value="LITURGICAL">Liturgical</option>
                  <option value="SOCIAL_ACTION">Social Action</option>
                  <option value="YOUTH">Youth</option>
                  <option value="FORMATION">Formation</option>
                  <option value="FINANCE_ADMIN">Finance / Admin</option>
                </Select>
              </FormField>
              <div className="sm:col-span-2">
                <FormField
                  id="min-desc"
                  label="Ministry Description"
                  optionalLabel="Optional"
                  error={minFieldErrors.description}
                  charCount={{ current: ministryDesc.length, max: 500 }}
                >
                  <Input
                    id="min-desc"
                    type="text"
                    maxLength={500}
                    placeholder="Brief scope of ministry"
                    invalid={Boolean(minFieldErrors.description)}
                    aria-describedby={getFieldDescribedBy("min-desc", minFieldErrors.description)}
                    value={ministryDesc}
                    onChange={(e) => {
                      setMinistryDesc(e.target.value);
                      setMinFieldErrors((prev) => omitFieldError(prev, "description"));
                    }}
                  />
                </FormField>
              </div>
              <div className="flex justify-end sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingMinistry}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-ink px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-ink-secondary disabled:opacity-60"
                >
                  {savingMinistry && <Spinner className="h-3.5 w-3.5" />}
                  {savingMinistry ? "Adding..." : "Add Ministry"}
                </button>
              </div>
            </form>
          )}
          {(ministryError || ministryNotice) && (
            <div className="mb-4 space-y-2">
              {ministryError && <FormAlert tone="error">{ministryError}</FormAlert>}
              {ministryNotice && <FormAlert tone="success">{ministryNotice}</FormAlert>}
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
                          setEditMinFieldErrors({});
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
      )}

      {(activeSection === "all" || activeSection === "families") && (
      <Card eyebrow="Households" title="Registered Families">
        {canManage && (
          <form noValidate onSubmit={addStandaloneFamily} className="mb-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="fam-name" label="Household Name" required error={famFieldErrors.familyName}>
              <Input
                id="fam-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="Household Surname / Title"
                invalid={Boolean(famFieldErrors.familyName)}
                aria-describedby={getFieldDescribedBy("fam-name", famFieldErrors.familyName)}
                value={newFamName}
                onChange={(e) => {
                  setNewFamName(e.target.value);
                  setFamFieldErrors((prev) => omitFieldError(prev, "familyName"));
                }}
              />
            </FormField>
            <FormField
              id="fam-zone"
              label="Barangay / Zone"
              optionalLabel="Optional"
              error={famFieldErrors.barangayZone}
            >
              <Input
                id="fam-zone"
                type="text"
                maxLength={120}
                placeholder="Barangay Damayan"
                invalid={Boolean(famFieldErrors.barangayZone)}
                aria-describedby={getFieldDescribedBy("fam-zone", famFieldErrors.barangayZone)}
                value={newFamZone}
                onChange={(e) => {
                  setNewFamZone(e.target.value);
                  setFamFieldErrors((prev) => omitFieldError(prev, "barangayZone"));
                }}
              />
            </FormField>
            <FormField
              id="fam-phone"
              label="Primary Phone"
              optionalLabel="Optional"
              error={famFieldErrors.primaryPhone}
            >
              <Input
                id="fam-phone"
                type="tel"
                maxLength={40}
                placeholder="+63 917 000 0000"
                invalid={Boolean(famFieldErrors.primaryPhone)}
                aria-describedby={getFieldDescribedBy("fam-phone", famFieldErrors.primaryPhone)}
                value={newFamPhone}
                onChange={(e) => {
                  setNewFamPhone(e.target.value);
                  setFamFieldErrors((prev) => omitFieldError(prev, "primaryPhone"));
                }}
              />
            </FormField>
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
            {familyError && <FormAlert tone="error">{familyError}</FormAlert>}
            {familyNotice && <FormAlert tone="success">{familyNotice}</FormAlert>}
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
                        setEditFamFieldErrors({});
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
      )}

      {(activeSection === "all" || activeSection === "parishioners") && (
      <Card eyebrow="Registered Households" title="Parishioner Directory">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveQuery(parSearch);
          }}
          className="mb-5 flex flex-wrap items-end gap-3 text-sm"
        >
          <div className="min-w-0 flex-1">
            <FormField id="par-search" label="Search Parishioners">
              <Input
                id="par-search"
                type="search"
                uiSize="sm"
                placeholder="Search by name, email, or phone..."
                value={parSearch}
                onChange={(e) => setParSearch(e.target.value)}
              />
            </FormField>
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
          <div className="mb-4">
            <FormAlert tone="success">{directoryNotice}</FormAlert>
          </div>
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
                        setEditParFieldErrors({});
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
      )}

      {(activeSection === "all" || activeSection === "memberships") && (
      <Card eyebrow="Volunteer Roster" title="Ministry Memberships & Roster">
        {(canManage || canManageOwn) && (
          <form noValidate onSubmit={assignMembership} className="mb-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="mem-ministry" label="Ministry" required error={memFieldErrors.ministryId}>
              <Select
                id="mem-ministry"
                required
                invalid={Boolean(memFieldErrors.ministryId)}
                aria-describedby={getFieldDescribedBy("mem-ministry", memFieldErrors.ministryId)}
                value={memMinistryId}
                onChange={(e) => {
                  setMemMinistryId(e.target.value);
                  setMemFieldErrors((prev) => omitFieldError(prev, "ministryId"));
                }}
              >
                {activeMinistries.length === 0 && <option value="">No active ministries available</option>}
                {activeMinistries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField
              id="mem-parishioner"
              label="Parishioner"
              required
              error={memFieldErrors.parishionerId}
            >
              <Select
                id="mem-parishioner"
                required
                invalid={Boolean(memFieldErrors.parishionerId)}
                aria-describedby={getFieldDescribedBy(
                  "mem-parishioner",
                  memFieldErrors.parishionerId
                )}
                value={memParishionerId}
                onChange={(e) => {
                  setMemParishionerId(e.target.value);
                  setMemFieldErrors((prev) => omitFieldError(prev, "parishionerId"));
                }}
              >
                {eligibleMembers.length === 0 && (
                  <option value="">No active parishioners available</option>
                )}
                {eligibleMembers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.lastName}, {p.firstName}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField
              id="mem-role"
              label="Role Title"
              optionalLabel="Optional"
              error={memFieldErrors.roleTitle}
            >
              <Input
                id="mem-role"
                type="text"
                maxLength={80}
                placeholder="Lector / Usher / Coordinator"
                invalid={Boolean(memFieldErrors.roleTitle)}
                aria-describedby={getFieldDescribedBy("mem-role", memFieldErrors.roleTitle)}
                value={memRoleTitle}
                onChange={(e) => {
                  setMemRoleTitle(e.target.value);
                  setMemFieldErrors((prev) => omitFieldError(prev, "roleTitle"));
                }}
              />
            </FormField>
            <FormField id="mem-joined" label="Joined Date" error={memFieldErrors.joinedDate}>
              <Input
                id="mem-joined"
                type="date"
                invalid={Boolean(memFieldErrors.joinedDate)}
                aria-describedby={getFieldDescribedBy("mem-joined", memFieldErrors.joinedDate)}
                value={memJoinedDate}
                onChange={(e) => {
                  setMemJoinedDate(e.target.value);
                  setMemFieldErrors((prev) => omitFieldError(prev, "joinedDate"));
                }}
              />
            </FormField>
            <div className="flex justify-end sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={savingMembership || activeMinistries.length === 0 || eligibleMembers.length === 0}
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
            {membershipError && <FormAlert tone="error">{membershipError}</FormAlert>}
            {membershipNotice && <FormAlert tone="success">{membershipNotice}</FormAlert>}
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
                        setEditMemFieldErrors({});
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
      )}

      <FormModal
        open={editingFam !== null}
        title="Edit Family Household"
        busy={editFamBusy}
        size="md"
        onClose={() => setEditingFam(null)}
      >
        <form noValidate onSubmit={submitEditFamily} className="space-y-4 text-sm">
          <FormField
            id="edit-fam-name"
            label="Family Name"
            required
            error={editFamFieldErrors.familyName}
          >
            <Input
              id="edit-fam-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              invalid={Boolean(editFamFieldErrors.familyName)}
              aria-describedby={getFieldDescribedBy("edit-fam-name", editFamFieldErrors.familyName)}
              value={editFamName}
              onChange={(e) => {
                setEditFamName(e.target.value);
                setEditFamFieldErrors((prev) => omitFieldError(prev, "familyName"));
              }}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-fam-zone"
              label="Barangay / Zone"
              error={editFamFieldErrors.barangayZone}
            >
              <Input
                id="edit-fam-zone"
                type="text"
                maxLength={120}
                invalid={Boolean(editFamFieldErrors.barangayZone)}
                aria-describedby={getFieldDescribedBy(
                  "edit-fam-zone",
                  editFamFieldErrors.barangayZone
                )}
                value={editFamZone}
                onChange={(e) => {
                  setEditFamZone(e.target.value);
                  setEditFamFieldErrors((prev) => omitFieldError(prev, "barangayZone"));
                }}
              />
            </FormField>
            <FormField
              id="edit-fam-phone"
              label="Primary Phone"
              error={editFamFieldErrors.primaryPhone}
            >
              <Input
                id="edit-fam-phone"
                type="tel"
                maxLength={40}
                invalid={Boolean(editFamFieldErrors.primaryPhone)}
                aria-describedby={getFieldDescribedBy(
                  "edit-fam-phone",
                  editFamFieldErrors.primaryPhone
                )}
                value={editFamPhone}
                onChange={(e) => {
                  setEditFamPhone(e.target.value);
                  setEditFamFieldErrors((prev) => omitFieldError(prev, "primaryPhone"));
                }}
              />
            </FormField>
          </div>
          <FormField
            id="edit-fam-email"
            label="Primary Email"
            error={editFamFieldErrors.primaryEmail}
          >
            <Input
              id="edit-fam-email"
              type="email"
              invalid={Boolean(editFamFieldErrors.primaryEmail)}
              aria-describedby={getFieldDescribedBy(
                "edit-fam-email",
                editFamFieldErrors.primaryEmail
              )}
              value={editFamEmail}
              onChange={(e) => {
                setEditFamEmail(e.target.value);
                setEditFamFieldErrors((prev) => omitFieldError(prev, "primaryEmail"));
              }}
            />
          </FormField>
          <FormField id="edit-fam-address" label="Address" error={editFamFieldErrors.address}>
            <Input
              id="edit-fam-address"
              type="text"
              maxLength={240}
              invalid={Boolean(editFamFieldErrors.address)}
              aria-describedby={getFieldDescribedBy("edit-fam-address", editFamFieldErrors.address)}
              value={editFamAddress}
              onChange={(e) => {
                setEditFamAddress(e.target.value);
                setEditFamFieldErrors((prev) => omitFieldError(prev, "address"));
              }}
            />
          </FormField>

          {editFamError && <FormAlert tone="error">{editFamError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={editFamBusy}
              onClick={() => setEditingFam(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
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
      </FormModal>

      <FormModal
        open={editingPar !== null}
        title="Edit Parishioner Profile"
        busy={editParBusy}
        size="md"
        onClose={() => setEditingPar(null)}
      >
        <form noValidate onSubmit={submitEditParishioner} className="space-y-4 text-sm">
          <FormField id="edit-par-family" label="Family Household">
            <Select
              id="edit-par-family"
              value={editParFamilyId}
              onChange={(e) => setEditParFamilyId(e.target.value)}
            >
              <option value="">No household assigned</option>
              {families.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.familyName}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-par-first"
              label="First Name"
              required
              error={editParFieldErrors.firstName}
            >
              <Input
                id="edit-par-first"
                type="text"
                required
                maxLength={80}
                invalid={Boolean(editParFieldErrors.firstName)}
                aria-describedby={getFieldDescribedBy(
                  "edit-par-first",
                  editParFieldErrors.firstName
                )}
                value={editParFirst}
                onChange={(e) => {
                  setEditParFirst(e.target.value);
                  setEditParFieldErrors((prev) => omitFieldError(prev, "firstName"));
                }}
              />
            </FormField>
            <FormField
              id="edit-par-last"
              label="Last Name"
              required
              error={editParFieldErrors.lastName}
            >
              <Input
                id="edit-par-last"
                type="text"
                required
                maxLength={80}
                invalid={Boolean(editParFieldErrors.lastName)}
                aria-describedby={getFieldDescribedBy(
                  "edit-par-last",
                  editParFieldErrors.lastName
                )}
                value={editParLast}
                onChange={(e) => {
                  setEditParLast(e.target.value);
                  setEditParFieldErrors((prev) => omitFieldError(prev, "lastName"));
                }}
              />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="edit-par-email" label="Email" error={editParFieldErrors.email}>
              <Input
                id="edit-par-email"
                type="email"
                invalid={Boolean(editParFieldErrors.email)}
                aria-describedby={getFieldDescribedBy("edit-par-email", editParFieldErrors.email)}
                value={editParEmail}
                onChange={(e) => {
                  setEditParEmail(e.target.value);
                  setEditParFieldErrors((prev) => omitFieldError(prev, "email"));
                }}
              />
            </FormField>
            <FormField id="edit-par-phone" label="Phone" error={editParFieldErrors.phone}>
              <Input
                id="edit-par-phone"
                type="tel"
                maxLength={40}
                invalid={Boolean(editParFieldErrors.phone)}
                aria-describedby={getFieldDescribedBy("edit-par-phone", editParFieldErrors.phone)}
                value={editParPhone}
                onChange={(e) => {
                  setEditParPhone(e.target.value);
                  setEditParFieldErrors((prev) => omitFieldError(prev, "phone"));
                }}
              />
            </FormField>
          </div>
          <FormField
            id="edit-par-role"
            label="Household Role"
            error={editParFieldErrors.householdRole}
          >
            <Input
              id="edit-par-role"
              type="text"
              maxLength={60}
              invalid={Boolean(editParFieldErrors.householdRole)}
              aria-describedby={getFieldDescribedBy(
                "edit-par-role",
                editParFieldErrors.householdRole
              )}
              value={editParRole}
              onChange={(e) => {
                setEditParRole(e.target.value);
                setEditParFieldErrors((prev) => omitFieldError(prev, "householdRole"));
              }}
            />
          </FormField>

          {editParError && <FormAlert tone="error">{editParError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={editParBusy}
              onClick={() => setEditingPar(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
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
      </FormModal>

      <FormModal
        open={editingMin !== null}
        title="Edit Parish Ministry"
        busy={editMinBusy}
        size="md"
        onClose={() => setEditingMin(null)}
      >
        <form noValidate onSubmit={submitEditMinistry} className="space-y-4 text-sm">
          <FormField
            id="edit-min-name"
            label="Ministry Name"
            required
            error={editMinFieldErrors.name}
          >
            <Input
              id="edit-min-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              invalid={Boolean(editMinFieldErrors.name)}
              aria-describedby={getFieldDescribedBy("edit-min-name", editMinFieldErrors.name)}
              value={editMinName}
              onChange={(e) => {
                setEditMinName(e.target.value);
                setEditMinFieldErrors((prev) => omitFieldError(prev, "name"));
              }}
            />
          </FormField>
          <FormField id="edit-min-cat" label="Category">
            <Select
              id="edit-min-cat"
              value={editMinCat}
              onChange={(e) => setEditMinCat(e.target.value as MinistryRow["category"])}
            >
              <option value="LITURGICAL">Liturgical</option>
              <option value="SOCIAL_ACTION">Social Action</option>
              <option value="YOUTH">Youth</option>
              <option value="FORMATION">Formation</option>
              <option value="FINANCE_ADMIN">Finance / Admin</option>
            </Select>
          </FormField>
          <FormField
            id="edit-min-desc"
            label="Description"
            error={editMinFieldErrors.description}
            charCount={{ current: editMinDesc.length, max: 500 }}
          >
            <Textarea
              id="edit-min-desc"
              rows={2}
              maxLength={500}
              invalid={Boolean(editMinFieldErrors.description)}
              aria-describedby={getFieldDescribedBy(
                "edit-min-desc",
                editMinFieldErrors.description
              )}
              value={editMinDesc}
              onChange={(e) => {
                setEditMinDesc(e.target.value);
                setEditMinFieldErrors((prev) => omitFieldError(prev, "description"));
              }}
            />
          </FormField>

          {editMinError && <FormAlert tone="error">{editMinError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={editMinBusy}
              onClick={() => setEditingMin(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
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
      </FormModal>

      <FormModal
        open={editingMem !== null}
        title="Edit Ministry Membership"
        subtitle={
          editingMem
            ? `${editingMem.parishionerLastName ?? ""}, ${editingMem.parishionerFirstName ?? ""} · ${editingMem.ministryName ?? "Ministry"}`
            : undefined
        }
        busy={editMemBusy}
        size="md"
        onClose={() => setEditingMem(null)}
      >
        <form noValidate onSubmit={submitEditMembership} className="space-y-4 text-sm">
          <FormField
            id="edit-mem-role"
            label="Role Title"
            error={editMemFieldErrors.roleTitle}
          >
            <Input
              id="edit-mem-role"
              type="text"
              maxLength={80}
              invalid={Boolean(editMemFieldErrors.roleTitle)}
              aria-describedby={getFieldDescribedBy(
                "edit-mem-role",
                editMemFieldErrors.roleTitle
              )}
              value={editMemRole}
              onChange={(e) => {
                setEditMemRole(e.target.value);
                setEditMemFieldErrors((prev) => omitFieldError(prev, "roleTitle"));
              }}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              id="edit-mem-joined"
              label="Joined Date"
              error={editMemFieldErrors.joinedDate}
            >
              <Input
                id="edit-mem-joined"
                type="date"
                invalid={Boolean(editMemFieldErrors.joinedDate)}
                aria-describedby={getFieldDescribedBy(
                  "edit-mem-joined",
                  editMemFieldErrors.joinedDate
                )}
                value={editMemJoined}
                onChange={(e) => {
                  setEditMemJoined(e.target.value);
                  setEditMemFieldErrors((prev) => omitFieldError(prev, "joinedDate"));
                }}
              />
            </FormField>
            <FormField id="edit-mem-status" label="Status">
              <Select
                id="edit-mem-status"
                value={editMemStatus}
                onChange={(e) => setEditMemStatus(e.target.value as "ACTIVE" | "INACTIVE")}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </FormField>
          </div>

          {editMemError && <FormAlert tone="error">{editMemError}</FormAlert>}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={editMemBusy}
              onClick={() => setEditingMem(null)}
              className="rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-travertine disabled:opacity-60"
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
      </FormModal>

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
