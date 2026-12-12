import type { PrismaClient, Prisma } from "@prisma/client";
import type { PublishingProvider } from "@/providers/publishing/publishing-provider.interface";

export class NonRetryableError extends Error {}
export type Db = Pick<PrismaClient, "publishingJob" | "publishingLog" | "$transaction">;
export type Outcome = "published" | "skipped" | "retry_scheduled" | "failed";

/** A job stuck in PROCESSING longer than this is treated as abandoned by a crashed worker. */
export const STALE_PROCESSING_MS = 5 * 60_000;

/**
 * One delivery of a publishing job. Safe to run more than once for the same job:
 *  1. Atomic claim (a single conditional UPDATE) means only one worker can move QUEUED/SCHEDULED to PROCESSING.
 *  2. A job that is already PUBLISHED, FAILED or CANCELLED is skipped without calling the provider.
 *  3. The approval status is re-checked here, not trusted from when the job was created.
 */
export async function processPublishingJob(db: Db, provider: PublishingProvider, jobId: string, opts: { isFinalAttempt: boolean; now?: Date }): Promise<Outcome> {
  const now = opts.now ?? new Date();
  const claim = await db.publishingJob.updateMany({
    where: { id: jobId, OR: [{ status: { in: ["QUEUED", "SCHEDULED"] } }, { status: "PROCESSING", startedAt: { lt: new Date(now.getTime() - STALE_PROCESSING_MS) } }] },
    data: { status: "PROCESSING", startedAt: now, attempts: { increment: 1 } },
  });
  if (claim.count === 0) return "skipped";

  const job = await db.publishingJob.findUnique({ where: { id: jobId }, include: { post: true } });
  if (!job) return "skipped";

  const finish = (status: "PUBLISHED" | "FAILED" | "QUEUED", data: Prisma.PublishingJobUpdateInput, log: { success: boolean; message: string; response?: Prisma.InputJsonValue }) =>
    db.$transaction([
      db.publishingJob.update({ where: { id: jobId }, data: { status, ...data } }),
      db.publishingLog.create({ data: { jobId, attempt: job.attempts, success: log.success, message: log.message, response: log.response } }),
    ]);

  if (job.post.approvalStatus !== "APPROVED") {
    const msg = `Not published: post is ${job.post.approvalStatus}, not APPROVED`;
    await finish("FAILED", { completedAt: now, lastError: msg }, { success: false, message: msg });
    throw new NonRetryableError(msg);
  }

  let result;
  try {
    result = await provider.publish({ idempotencyKey: job.idempotencyKey, platform: job.platform, caption: job.post.caption, hashtags: job.post.hashtags, cta: job.post.cta, attempt: job.attempts });
  } catch (e) {
    result = { ok: false as const, retryable: true, error: e instanceof Error ? e.message : "Provider error" };
  }

  if (result.ok) {
    await finish("PUBLISHED", { completedAt: new Date(), lastError: null, providerResponse: result.response as Prisma.InputJsonValue }, { success: true, message: "Published (simulated)", response: result.response as Prisma.InputJsonValue });
    return "published";
  }

  const response = (result.response ?? undefined) as Prisma.InputJsonValue | undefined;
  if (!result.retryable || opts.isFinalAttempt) {
    await finish("FAILED", { completedAt: new Date(), lastError: result.error, providerResponse: response }, { success: false, message: result.error, response });
    if (!result.retryable) throw new NonRetryableError(result.error);
    return "failed";
  }
  await finish("QUEUED", { lastError: result.error, providerResponse: response }, { success: false, message: `${result.error}. Will retry with backoff.`, response });
  throw new Error(result.error); // BullMQ schedules the next attempt with exponential backoff
}
