import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { getDashboardStats } from "@/services/analytics.service";
export const GET = handler(async () => ok(await getDashboardStats((await requireUser()).id)));
