import { requireUser } from "@/lib/auth/session";
import { createPostSchema, listPostsSchema } from "@/lib/validation/schemas";
import { handler, ok } from "@/lib/utils/api";
import { createPost, listPosts } from "@/services/post.service";

export const GET = handler(async (req: Request) => {
  const user = await requireUser();
  const q = listPostsSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return ok(await listPosts(user.id, q));
});
export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  return ok(await createPost(user.id, createPostSchema.parse(await req.json())), 201);
});
