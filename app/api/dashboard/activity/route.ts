import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { getDashboardActivity } from "@/services/analytics.service";
export const GET = handler(async () => ok(await getDashboardActivity((await requireUser()).id)));
