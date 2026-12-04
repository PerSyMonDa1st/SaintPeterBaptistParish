import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/card";

export function AccessRestrictedCard({
  title = "Access Restricted",
  message = "Your current parish staff role does not include permission to view or manage this workspace.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <Card eyebrow="Permissions" title={title}>
      <div className="flex flex-col items-start gap-4 text-sm">
        <div className="flex items-start gap-3 rounded-2xl border border-brass/30 bg-brass-wash px-4 py-3.5 text-brass-deep">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="text-xs leading-relaxed sm:text-sm">{message}</p>
        </div>
        <Link
          href="/admin"
          className="inline-flex items-center rounded-xl border border-chiseled bg-paper px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-travertine"
        >
          Return to Dashboard
        </Link>
      </div>
    </Card>
  );
}
