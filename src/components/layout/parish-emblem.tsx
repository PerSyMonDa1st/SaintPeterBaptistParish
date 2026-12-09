import Image from "next/image";
import { cn } from "@/lib/utils";

/** Official circular seal of St. Peter Baptist Parish (Old Moriones, Ocampo, Cam. Sur). */
export function ParishEmblem({
  className = "h-9 w-9",
  alt = "",
  priority = false,
}: {
  className?: string;
  alt?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/images/parish-logo.png"
      alt={alt}
      aria-hidden={alt === "" ? true : undefined}
      width={128}
      height={128}
      priority={priority}
      className={cn("aspect-square object-contain", className)}
    />
  );
}
