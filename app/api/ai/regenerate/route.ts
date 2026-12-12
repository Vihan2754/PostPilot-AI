import { requireUser } from "@/lib/auth/session";
import { refineRequestSchema } from "@/lib/validation/ai";
import { handler, ok, ApiError } from "@/lib/utils/api";
import { rateLimitShared } from "@/lib/utils/rate-limit";
import { refineContent } from "@/services/ai.service";

export const maxDuration = 60; // Gemini can be slow; avoids the default serverless timeout

export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  const rl = await rateLimitShared(`ai:${user.id}`, 10, 60_000);
  if (!rl.ok) throw new ApiError(429, "RATE_LIMITED", `Too many AI requests. Try again in ${rl.retryAfterSec}s.`);
  return ok(await refineContent(user.id, refineRequestSchema.parse(await req.json())));
});
