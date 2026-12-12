import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AiError } from "@/lib/ai/gemini";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
export const notFound = (what = "Resource") => new ApiError(404, "NOT_FOUND", `${what} not found`);
export const unauthorized = () => new ApiError(401, "UNAUTHORIZED", "You need to sign in");

export const ok = <T,>(data: T, status = 200) => NextResponse.json({ data }, { status });

/** Wrap a route handler so every error becomes a consistent `{ error: { code, message } }` response. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try { return await fn(...args); }
    catch (e) {
      if (e instanceof ApiError) return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "Invalid request", details: e.flatten().fieldErrors } }, { status: 400 });
      if (e instanceof AiError) return NextResponse.json({ error: { code: e.code, message: e.message } }, { status: e.status });
      console.error("[api] unhandled", e);
      return NextResponse.json({ error: { code: "INTERNAL", message: "Something went wrong" } }, { status: 500 });
    }
  };
}
