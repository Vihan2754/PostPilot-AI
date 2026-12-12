import { requireUser } from "@/lib/auth/session";
import { businessSchema } from "@/lib/validation/schemas";
import { handler, ok } from "@/lib/utils/api";
import { createBusiness, listBusinesses } from "@/services/business.service";

export const GET = handler(async () => ok(await listBusinesses((await requireUser()).id)));
export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  return ok(await createBusiness(user.id, businessSchema.parse(await req.json())), 201);
});
