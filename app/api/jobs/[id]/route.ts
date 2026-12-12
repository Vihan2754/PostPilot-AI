import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { getJob } from "@/services/jobs.service";

export const GET = handler(async (_: Request, { params }: { params: Promise<{ id: string }> }) => ok(await getJob((await requireUser()).id, (await params).id)));
