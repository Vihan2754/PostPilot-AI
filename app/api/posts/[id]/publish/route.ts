import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { publishNow } from "@/services/publishing.service";

type Ctx = { params: Promise<{ id: string }> };
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return ok(await publishNow(user.id, id), 202);
});
