import { requireUser } from "@/lib/auth/session";
import { handler, ok } from "@/lib/utils/api";
import { retryJob } from "@/services/publishing.service";

export const POST = handler(async (_: Request, { params }: { params: Promise<{ id: string }> }) => ok(await retryJob((await requireUser()).id, (await params).id), 202));
