import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function extractPgCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  if ("code" in err && (err as { code?: unknown }).code) {
    return String((err as { code?: unknown }).code);
  }
  if ("cause" in err && typeof (err as { cause?: unknown }).cause === "object" && (err as { cause?: unknown }).cause !== null) {
    const cause = (err as { cause: { code?: unknown } }).cause;
    if (cause.code) return String(cause.code);
  }
  return undefined;
}

export function jsonError(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return NextResponse.json(
      { error: err.message, ...(err.details !== undefined ? { details: err.details } : {}) },
      { status: err.status }
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: err.flatten().fieldErrors },
      { status: 400 }
    );
  }
  const pgCode = extractPgCode(err);
  if (pgCode === "23P01") {
    return NextResponse.json(
      { error: "Schedule conflict: requested slot overlaps an already confirmed booking." },
      { status: 409 }
    );
  }
  if (pgCode === "23505") {
    return NextResponse.json({ error: "Duplicate record violates uniqueness constraint." }, { status: 409 });
  }
  if (pgCode === "22P02") {
    return NextResponse.json({ error: "Invalid identifier format." }, { status: 400 });
  }
  if (pgCode === "22007") {
    return NextResponse.json({ error: "Invalid date or time format." }, { status: 400 });
  }
  if (pgCode === "23503") {
    return NextResponse.json({ error: "Operation conflicts with referenced records." }, { status: 409 });
  }
  console.error("[api-error]", err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
