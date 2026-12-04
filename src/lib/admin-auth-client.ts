import { clearClientCache } from "@/lib/client-cache";

export function isSafeAdminNextPath(raw: string | null | undefined): string {
  if (!raw) return "/admin";
  const trimmed = raw.trim();
  if (
    (trimmed === "/admin" || trimmed.startsWith("/admin/")) &&
    !trimmed.startsWith("//") &&
    trimmed !== "/admin/login" &&
    !trimmed.startsWith("/admin/login?") &&
    !trimmed.startsWith("/admin/login/")
  ) {
    return trimmed;
  }
  return "/admin";
}

export function redirectToAdminLogin(): void {
  clearClientCache();
  if (typeof window === "undefined") return;
  const current = `${window.location.pathname}${window.location.search}`;
  const safeNext = isSafeAdminNextPath(current);
  const target =
    safeNext !== "/admin"
      ? `/admin/login?next=${encodeURIComponent(safeNext)}`
      : "/admin/login";
  window.location.replace(target);
}
