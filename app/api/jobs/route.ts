import { requireUser } from "@/lib/auth/session";
import { listJobsSchema } from "@/lib/validation/schemas";
import { handler, ok } from "@/lib/utils/api";
import { listJobs } from "@/services/jobs.service";

export const GET = handler(async (req: Request) => {
  const user = await requireUser();
  return ok(await listJobs(user.id, listJobsSchema.parse(Object.fromEntries(new URL(req.url).searchParams))));
});
