"use client";

import { ArrowRight, Lock } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { InView, Magnetic } from "@/components/motion-primitives";
import { Spinner } from "@/components/ui/spinner";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Login failed");
        return;
      }
      const nextParam = new URLSearchParams(window.location.search).get("next");
      const safeNext =
        nextParam &&
        nextParam.startsWith("/admin") &&
        !nextParam.startsWith("//") &&
        nextParam !== "/admin/login"
          ? nextParam
          : "/admin";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Network error while signing in");
    } finally {
      setLoading(false);
    }
  }

  return (
    <InView className="mx-auto my-8 max-w-4xl sm:my-14">
      <div className="grid overflow-hidden rounded-3xl border border-chiseled bg-paper shadow-md lg:grid-cols-12">
        <div className="relative flex flex-col justify-between bg-ink p-8 text-walnut-ink lg:col-span-5">
          <Image
            src="/images/hero-sanctuary.jpg"
            alt="San Pedro Bautista Parish sanctuary pews and limestone arches"
            fill
            priority
            sizes="(min-width: 1024px) 360px, 100vw"
            className="object-cover object-center opacity-50"
          />
          <div aria-hidden="true" className="closing-sanctuary-scrim pointer-events-none absolute inset-0" />

          <div className="relative z-10 flex items-center gap-3">
            <ParishEmblem className="h-9 w-9 shrink-0 text-brass-soft" />
            <div>
              <div className="font-serif text-lg font-medium text-walnut-ink">
                San Pedro Bautista Parish
              </div>
              <div className="text-xs text-walnut-muted">Old Moriones, Ocampo, Camarines Sur</div>
            </div>
          </div>

          <div className="relative z-10 mt-12 space-y-2 lg:mt-20">
            <p className="font-serif text-xl font-normal leading-snug text-walnut-ink">
              Parish donations, sacramental records, Mass schedules, and office requests in one place.
            </p>
            <p className="text-xs leading-relaxed text-walnut-body/85">
              Works identically online on Cloud Node and offline at the Local Parish Office Node.
            </p>
          </div>
        </div>

        <div className="p-7 sm:p-10 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-brass-deep">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Authorized Parish Personnel</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-normal text-ink">
            Parish Staff Sign In
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-stone">
            Sign in with your parish staff account. Works both online and offline at the parish office.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-xs font-semibold text-ink-secondary">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border px-4 py-3 text-sm"
                placeholder="staff@spbp.local"
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block text-xs font-semibold text-ink-secondary">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border px-4 py-3 text-sm"
              />
            </div>
            {error && (
              <p role="alert" className="rounded-2xl border border-crimson/25 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
                {error}
              </p>
            )}
            <div className="pt-2">
              <Magnetic intensity={0.12} range={80}>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-umber px-6 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  {loading ? (
                    <>
                      <Spinner className="h-4 w-4" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </Magnetic>
            </div>
          </form>
        </div>
      </div>
    </InView>
  );
}
