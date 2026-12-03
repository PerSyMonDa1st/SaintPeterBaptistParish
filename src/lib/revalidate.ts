import { revalidatePath } from "next/cache";

export function safeRevalidatePath(path: string, type?: "page" | "layout"): void {
  try {
    revalidatePath(path, type);
  } catch {
    // Ignore when called outside a Next.js request/runtime context (e.g., Vitest)
  }
}

export function safeRevalidatePaths(paths: readonly string[]): void {
  for (const path of paths) {
    safeRevalidatePath(path);
  }
}
