"use client";

import { ArrowRight, Lock } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useAdminSession } from "@/components/admin/admin-session-context";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { InView, Magnetic } from "@/components/motion-primitives";
import {
  FormAlert,
  FormField,
  Input,
  PasswordInput,
  getFieldDescribedBy,
} from "@/components/ui/form";
import { Spinner } from "@/components/ui/spinner";
import { clearClientCache } from "@/lib/client-cache";
import {
  type FieldErrors,
  focusFirstInvalidField,
  isValidEmail,
  parseApiFormError,
} from "@/lib/form-validation";

type LoginField = "email" | "password";

export default function AdminLoginPage() {
  const sessionUser = useAdminSession();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<LoginField>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (sessionUser) {
      window.location.replace("/admin");
    }
  }, [sessionUser]);

  if (sessionUser) {
    return (
      <div className="mx-auto my-16 flex max-w-md flex-col items-center gap-3 rounded-3xl border border-chiseled bg-paper p-8 text-center shadow-sm">
        <Spinner className="h-6 w-6 text-umber" />
        <p className="font-serif text-lg text-ink">Redirecting to Staff Dashboard...</p>
      </div>
    );
  }

  function clearFieldError(field: LoginField) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const nextErrors: FieldErrors<LoginField> = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      nextErrors.email = "Email is required.";
    } else if (!isValidEmail(trimmedEmail)) {
      nextErrors.email = "Please enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Password is required.";
    } else if (password.length < 6) {
      nextErrors.password = "Password must be at least 6 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError("Please review the highlighted fields below.");
      focusFirstInvalidField(formRef.current);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    let redirecting = false;
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: Record<string, string[]>;
      };
      if (!res.ok) {
        const parsed = parseApiFormError<LoginField>(data, {
          fallback: "Login failed",
          validationFallback: "Please review the highlighted fields below.",
          fieldMap: {
            email: "email",
            password: "password",
          },
        });
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.formError);
        if (Object.keys(parsed.fieldErrors).length > 0) {
          focusFirstInvalidField(formRef.current);
        }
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
      clearClientCache();
      redirecting = true;
      window.location.replace(safeNext);
    } catch {
      setError("Network error while signing in");
    } finally {
      if (!redirecting) {
        setLoading(false);
      }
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
            <ParishEmblem priority className="h-11 w-11 shrink-0" />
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

          <form ref={formRef} noValidate onSubmit={handleSubmit} className="mt-7 space-y-5">
            <FormField id="email" label="Email" required error={fieldErrors.email}>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError("email");
                }}
                invalid={Boolean(fieldErrors.email)}
                aria-describedby={getFieldDescribedBy("email", fieldErrors.email)}
                placeholder="staff@spbp.local"
              />
            </FormField>

            <FormField id="password" label="Password" required error={fieldErrors.password}>
              <PasswordInput
                id="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError("password");
                }}
                invalid={Boolean(fieldErrors.password)}
                aria-describedby={getFieldDescribedBy("password", fieldErrors.password)}
              />
            </FormField>

            {error && <FormAlert tone="error">{error}</FormAlert>}

            <div className="pt-2">
              <Magnetic intensity={0.12} range={80}>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-umber px-6 py-3.5 text-sm font-semibold text-walnut-ink transition-colors hover:bg-umber-hover disabled:opacity-60"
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
