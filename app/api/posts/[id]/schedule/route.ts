import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { scheduleSchema } from "@/lib/validation/schemas";
import { schedulePost } from "@/services/publishing.service";

type Ctx = { params: Promise<{ id: string }> };
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const { scheduledAt } = scheduleSchema.parse(await req.json());
  return ok(await schedulePost(user.id, id, scheduledAt), 202);
});
