import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { registerSchema } from "@/lib/validation/schemas";
import { handler, ok, ApiError } from "@/lib/utils/api";
import { rateLimitShared } from "@/lib/utils/rate-limit";

export const POST = handler(async (req: Request) => {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!(await rateLimitShared(`register:${ip}`, 10, 60 * 60_000)).ok) throw new ApiError(429, "RATE_LIMITED", "Too many sign-ups. Try again later.");
  const input = registerSchema.parse(await req.json());
  if (await prisma.user.findUnique({ where: { email: input.email } })) throw new ApiError(409, "EMAIL_TAKEN", "An account with this email already exists");
  const user = await prisma.user.create({ data: { name: input.name, email: input.email, passwordHash: await bcrypt.hash(input.password, 12) }, select: { id: true, email: true, name: true } });
  return ok(user, 201);
});
