"use client";

import { DatabaseBackup, ExternalLink, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ParishEmblem } from "@/components/layout/parish-emblem";

export default function OfficeLoginPage() {
  const router = useRouter();
  const [parCode, setParCode] = useState("spbp");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [parName, setParName] = useState("San Pedro Bautista Parish");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/office/auth/login")
      .then((r) => r.json())
      .then((d) => {
        if (d.parCode) setParCode(d.parCode);
        if (d.parName) setParName(d.parName);
        if (d.lastBackup) setLastBackup(d.lastBackup);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/office/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parCode, username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }
      router.push(data.redirectTo || "/office/transactions/receipts");
      router.refresh();
    } catch {
      setError("Network error while contacting the local office server.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-3xl border border-chiseled bg-paper p-8 shadow-xs">
        <div className="mb-6 flex flex-col items-center text-center">
          <ParishEmblem priority className="h-14 w-14" />
          <p className="mt-4 font-serif text-xs italic text-brass-deep">
            Archdiocese of Caceres · Local Office Node
          </p>
          <h1 className="mt-1 font-serif text-2xl font-normal tracking-[-0.015em] text-ink">
            {parName}
          </h1>
          <p className="mt-1 text-xs text-muted-stone">
            Sign in using your existing CaceresSys account (parishdb)
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-crimson/30 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-semibold text-ink-secondary">
            <span>Parish Code</span>
            <input
              required
              value={parCode}
              onChange={(e) => setParCode(e.target.value)}
              placeholder="spbp"
              className="w-full rounded-xl border border-chiseled px-3.5 py-2.5 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-ink-secondary">
            <span>Username</span>
            <input
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-chiseled px-3.5 py-2.5 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-ink-secondary">
            <span>Password</span>
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-chiseled px-3.5 py-2.5 text-sm text-ink"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-umber px-4 py-2.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? "Signing in..." : "Sign In to Office Portal"}</span>
          </button>
        </form>

        <div className="mt-6 flex flex-col gap-2 border-t border-parchment pt-4 text-xs text-muted-stone">
          <div className="flex items-center justify-center gap-1.5">
            <DatabaseBackup className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Last Backup: {lastBackup ?? "Not recorded"}</span>
          </div>
          <a
            href="http://localhost/parElec/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1 font-semibold text-umber hover:underline"
          >
            <span>Open Old CaceresSys GUI</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}
