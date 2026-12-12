import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { approveSchema } from "@/lib/validation/schemas";
import { approvePost } from "@/services/approval.service";

type Ctx = { params: Promise<{ id: string }> };
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const body = approveSchema.parse(await req.json().catch(() => ({})));
  return ok(await approvePost(user.id, id, body));
});
