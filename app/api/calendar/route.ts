import { requireUser } from "@/lib/auth/session";
import { calendarSchema } from "@/lib/validation/schemas";
import { handler, ok } from "@/lib/utils/api";
import { getCalendar } from "@/services/analytics.service";
export const GET = handler(async (req: Request) => {
  const user = await requireUser();
  return ok(await getCalendar(user.id, calendarSchema.parse(Object.fromEntries(new URL(req.url).searchParams))));
});
