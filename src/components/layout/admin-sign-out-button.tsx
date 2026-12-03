"use client";

import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { clearClientCache } from "@/lib/client-cache";

export function AdminSignOutButton() {
  const [signingOut, setSigningOut] = useState(false);

  return (
    <form
      action="/api/admin/auth/logout"
      method="POST"
      onSubmit={() => {
        setSigningOut(true);
        clearClientCache();
      }}
    >
      <button
        type="submit"
        disabled={signingOut}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-umber px-4 py-1.5 font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
      >
        {signingOut ? (
          <>
            <Spinner className="h-3.5 w-3.5" />
            <span>Signing out...</span>
          </>
        ) : (
          <span>Sign Out</span>
        )}
      </button>
    </form>
  );
}
