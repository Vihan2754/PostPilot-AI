import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { duplicatePost } from "@/services/post.service";

type Ctx = { params: Promise<{ id: string }> };
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  return ok(await duplicatePost(user.id, id), 201);
});
