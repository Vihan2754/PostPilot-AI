import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { validateText } from "@/services/ai.service";

const schema = z.object({ businessId: z.string(), title: z.string().default(""), caption: z.string().min(1), cta: z.string().default(""), hashtags: z.array(z.string()).default([]) });
export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  const { businessId, ...post } = schema.parse(await req.json());
  return ok(await validateText(user.id, businessId, post));
});
