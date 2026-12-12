import { requireUser } from "@/lib/auth/session";
import { updatePostSchema } from "@/lib/validation/schemas";
import { handler, ok } from "@/lib/utils/api";
import { deletePost, getPostDetail, updatePost } from "@/services/post.service";

type Ctx = { params: Promise<{ id: string }> };
export const GET = handler(async (_: Request, { params }: Ctx) => ok(await getPostDetail((await requireUser()).id, (await params).id)));
export const PATCH = handler(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  return ok(await updatePost(user.id, (await params).id, updatePostSchema.parse(await req.json())));
});
export const DELETE = handler(async (_: Request, { params }: Ctx) => {
  await deletePost((await requireUser()).id, (await params).id);
  return ok({ deleted: true });
});
