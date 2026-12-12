import { requireUser } from "@/lib/auth/session";
import { businessUpdateSchema } from "@/lib/validation/schemas";
import { handler, ok } from "@/lib/utils/api";
import { updateBusiness } from "@/services/business.service";

export const PATCH = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await params;
  return ok(await updateBusiness(user.id, id, businessUpdateSchema.parse(await req.json())));
});
