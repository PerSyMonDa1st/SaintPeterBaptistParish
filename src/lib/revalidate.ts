import { revalidatePath } from "next/cache";
import { LOCALES } from "@/i18n/config";

export function safeRevalidatePath(path: string, type?: "page" | "layout"): void {
  try {
    if (path.startsWith("/admin") || path.startsWith("/api")) {
      revalidatePath(path, type);
      return;
    }

    if (type === "page") {
      if (path === "/bulletins/[slug]") {
        revalidatePath("/[locale]/bulletins/[slug]", "page");
        for (const loc of LOCALES) {
          revalidatePath(`/${loc}/bulletins`);
        }
        return;
      }
      revalidatePath(`/[locale]${path === "/" ? "" : path}`, "page");
      return;
    }

    revalidatePath(path, type);
    const suffix = path === "/" ? "" : path;
    for (const loc of LOCALES) {
      revalidatePath(`/${loc}${suffix}`);
    }
  } catch {
    // Ignore when called outside a Next.js request/runtime context (e.g., Vitest)
  }
}

export function safeRevalidatePaths(paths: readonly string[]): void {
  for (const path of paths) {
    safeRevalidatePath(path);
  }
}
