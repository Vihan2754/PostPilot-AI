import { Queue, type JobsOptions } from "bullmq";
import { getRedis } from "@/lib/redis/connection";

export const PUBLISHING_QUEUE = "publishing";
export const MAX_ATTEMPTS = 3;
export const BACKOFF_DELAY_MS = 5_000; // 5s, 10s, ... (exponential)

export const JOB_OPTIONS: JobsOptions = {
  attempts: MAX_ATTEMPTS,
  backoff: { type: "exponential", delay: BACKOFF_DELAY_MS },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

export type QueueJobData = { jobId: string };
export type EnqueueInput = { id: string; idempotencyKey: string; attempts: number; scheduledFor: Date | null };

let queue: Queue<QueueJobData> | undefined;
const getQueue = () => (queue ??= new Queue<QueueJobData>(PUBLISHING_QUEUE, { connection: getRedis("producer") }));

/** BullMQ forbids ":" in custom ids, so the id is `${idempotencyKey}-r${attemptsSoFar}`. Re-adding the same id is a no-op, which dedupes double clicks. */
export const queueJobId = (j: Pick<EnqueueInput, "idempotencyKey" | "attempts">) => `${j.idempotencyKey}-r${j.attempts}`;

export async function enqueuePublishing(j: EnqueueInput): Promise<void> {
  const delay = j.scheduledFor ? Math.max(0, j.scheduledFor.getTime() - Date.now()) : 0;
  await getQueue().add("publish", { jobId: j.id }, { ...JOB_OPTIONS, jobId: queueJobId(j), delay });
}

/** Best effort. The worker also refuses to run a cancelled job, so a missed removal is harmless. */
export async function removeFromQueue(j: Pick<EnqueueInput, "idempotencyKey" | "attempts">): Promise<void> {
  try { await (await getQueue().getJob(queueJobId(j)))?.remove(); } catch (e) { console.warn("[queue] remove failed", e instanceof Error ? e.message : e); }
}
