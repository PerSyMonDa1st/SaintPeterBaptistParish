import { Church, ClipboardList, Landmark, ShieldCheck, Users } from "lucide-react";
import type { StaffRole } from "@/db/schema/common";
import type { ClergyRole } from "@/db/schema/priests";
import {
  CLERGY_ROLE_META,
  getStaffInitials,
  STAFF_ROLE_META,
  type StaffRoleIconKey,
} from "@/lib/staff-identity";
import { cn } from "@/lib/utils";

function RoleIcon({
  iconKey,
  className,
}: {
  iconKey: StaffRoleIconKey;
  className?: string;
}) {
  switch (iconKey) {
    case "church":
      return <Church className={className} aria-hidden="true" />;
    case "shield":
      return <ShieldCheck className={className} aria-hidden="true" />;
    case "clipboard":
      return <ClipboardList className={className} aria-hidden="true" />;
    case "landmark":
      return <Landmark className={className} aria-hidden="true" />;
    case "users":
      return <Users className={className} aria-hidden="true" />;
  }
}

export function StaffAvatar({
  fullName,
  honorific,
  role,
  size = "md",
  className,
}: {
  fullName: string;
  honorific?: string | null;
  role: StaffRole;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const meta = STAFF_ROLE_META[role];
  const initials = getStaffInitials(fullName);
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 text-[11px]"
      : size === "lg"
        ? "h-12 w-12 text-sm"
        : "h-10 w-10 text-xs";

  return (
    <span
      aria-hidden="true"
      title={honorific ? `${honorific} ${fullName}` : fullName}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-serif font-medium tracking-wide",
        sizeClass,
        meta.avatarClass,
        className
      )}
    >
      {initials}
    </span>
  );
}

export function StaffRoleBadge({
  role,
  titleLabel,
  showCode = false,
  className,
}: {
  role: StaffRole;
  titleLabel?: string | null;
  showCode?: boolean;
  className?: string;
}) {
  const meta = STAFF_ROLE_META[role];
  const primaryLabel = titleLabel?.trim() || meta.label;

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
          meta.badgeClass
        )}
      >
        <RoleIcon iconKey={meta.iconKey} className="h-3.5 w-3.5 shrink-0" />
        <span>{primaryLabel}</span>
      </span>
      {showCode && (
        <span className="rounded-md border border-chiseled bg-limestone px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-stone">
          {role}
        </span>
      )}
    </span>
  );
}

export function ClergyRoleBadge({
  clergyRole,
  label,
  className,
}: {
  clergyRole: ClergyRole;
  label?: string;
  className?: string;
}) {
  const meta = CLERGY_ROLE_META[clergyRole];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-0.5 text-xs font-semibold",
        meta.badgeClass,
        className
      )}
    >
      <Church className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? meta.label}</span>
    </span>
  );
}
