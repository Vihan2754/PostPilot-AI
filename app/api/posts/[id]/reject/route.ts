import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { rejectSchema } from "@/lib/validation/schemas";
import { rejectPost } from "@/services/approval.service";

type Ctx = { params: Promise<{ id: string }> };
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const { reason } = rejectSchema.parse(await req.json());
  return ok(await rejectPost(user.id, id, reason));
});
