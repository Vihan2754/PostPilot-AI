import { prisma } from "@/lib/db/prisma";
import { ApiError, notFound } from "@/lib/utils/api";
import { enqueuePublishing, removeFromQueue } from "@/workers/queues/publishing.queue";

type Platform = "FACEBOOK" | "INSTAGRAM";
const ACTIVE = ["QUEUED", "SCHEDULED", "PROCESSING", "PUBLISHED"] as const;

async function ownedApprovedPost(userId: string, postId: string) {
  // imported lazily to avoid a circular import with post.service
  const { findOwnedPost } = await import("./post.service");
  const post = await findOwnedPost(userId, postId);
  if (post.approvalStatus !== "APPROVED") throw new ApiError(409, "NOT_APPROVED", `Only approved posts can be published. This post is ${post.approvalStatus}.`);
  return post;
}

const isUniqueViolation = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";

/**
 * Idempotent job creation. If this post already has a live or published job for the platform, that job is returned
 * and nothing new is created. The key is `${postId}-${platform}-${n}` (n = jobs so far) with a UNIQUE constraint, so
 * two simultaneous requests cannot both insert: the loser gets a unique violation and returns the winner's row.
 */
async function createJob(postId: string, platform: Platform, status: "QUEUED" | "SCHEDULED", scheduledFor: Date | null) {
  const find = () => prisma.publishingJob.findFirst({ where: { postId, platform, status: { in: [...ACTIVE] } } });
  const existing = await find();
  if (existing) return { job: existing, created: false };
  const n = await prisma.publishingJob.count({ where: { postId, platform } });
  try {
    const job = await prisma.publishingJob.create({ data: { postId, platform, status, scheduledFor, idempotencyKey: `${postId}-${platform}-${n}` } });
    return { job, created: true };
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const winner = await find();
    if (!winner) throw e;
    return { job: winner, created: false };
  }
}

async function enqueueOrFail(job: { id: string; idempotencyKey: string; attempts: number; scheduledFor: Date | null }) {
  try { await enqueuePublishing(job); }
  catch (e) {
    console.error("[publishing] enqueue failed", e instanceof Error ? e.message : e);
    await prisma.publishingJob.update({ where: { id: job.id }, data: { status: "FAILED", lastError: "Could not reach the job queue. Use Retry once it is back.", completedAt: new Date() } });
    throw new ApiError(503, "QUEUE_UNAVAILABLE", "The publishing queue is unavailable. The job was saved as failed, so you can retry it.");
  }
}

export async function publishNow(userId: string, postId: string) {
  const post = await ownedApprovedPost(userId, postId);
  const jobs = [];
  for (const platform of post.platforms as Platform[]) {
    const { job, created } = await createJob(postId, platform, "QUEUED", null);
    if (created) await enqueueOrFail(job);
    jobs.push(job);
  }
  return jobs;
}

export async function schedulePost(userId: string, postId: string, scheduledAt: Date) {
  const post = await ownedApprovedPost(userId, postId);
  if (scheduledAt.getTime() <= Date.now()) throw new ApiError(400, "PAST_DATE", "Choose a time in the future.");
  if (scheduledAt.getTime() > Date.now() + 365 * 86_400_000) throw new ApiError(400, "TOO_FAR", "You can schedule up to one year ahead.");

  const live = await prisma.publishingJob.findMany({ where: { postId, status: { in: [...ACTIVE] } } });
  const blocker = live.find((j: { status: string }) => j.status !== "SCHEDULED");
  if (blocker) throw new ApiError(409, "ALREADY_PUBLISHING", `This post is already ${blocker.status.toLowerCase()} on ${blocker.platform.toLowerCase()}.`);
  await cancelActiveJobs(postId); // rescheduling = cancel the old SCHEDULED jobs, create new ones

  const jobs = [];
  for (const platform of post.platforms as Platform[]) {
    const { job, created } = await createJob(postId, platform, "SCHEDULED", scheduledAt);
    if (created) await enqueueOrFail(job);
    jobs.push(job);
  }
  await prisma.post.update({ where: { id: postId }, data: { scheduledAt } });
  return jobs;
}

/** Cancels jobs that have not started. PROCESSING and PUBLISHED jobs are never touched. */
export async function cancelActiveJobs(postId: string) {
  const pending = await prisma.publishingJob.findMany({ where: { postId, status: { in: ["QUEUED", "SCHEDULED"] } } });
  for (const j of pending) {
    const res = await prisma.publishingJob.updateMany({ where: { id: j.id, status: { in: ["QUEUED", "SCHEDULED"] } }, data: { status: "CANCELLED", completedAt: new Date() } });
    if (res.count) await removeFromQueue(j);
  }
  return pending.length;
}

export async function cancelPost(userId: string, postId: string) {
  const { findOwnedPost } = await import("./post.service");
  await findOwnedPost(userId, postId);
  const count = await cancelActiveJobs(postId);
  if (count === 0) throw new ApiError(409, "NOTHING_TO_CANCEL", "No queued or scheduled jobs to cancel.");
  await prisma.post.update({ where: { id: postId }, data: { scheduledAt: null } });
  return { cancelled: count };
}

export async function retryJob(userId: string, jobId: string) {
  const job = await prisma.publishingJob.findFirst({ where: { id: jobId, post: { business: { userId } } }, include: { post: true } });
  if (!job) throw notFound("Job");
  if (job.status !== "FAILED") throw new ApiError(409, "NOT_RETRYABLE", "Only failed jobs can be retried.");
  if (job.post.approvalStatus !== "APPROVED") throw new ApiError(409, "NOT_APPROVED", "This post is no longer approved, so it can't be retried.");
  const res = await prisma.publishingJob.updateMany({ where: { id: jobId, status: "FAILED" }, data: { status: "QUEUED", lastError: null, completedAt: null, startedAt: null, scheduledFor: null } });
  if (res.count === 0) throw new ApiError(409, "NOT_RETRYABLE", "This job was already retried.");
  await enqueueOrFail({ id: job.id, idempotencyKey: job.idempotencyKey, attempts: job.attempts, scheduledFor: null });
  return prisma.publishingJob.findUnique({ where: { id: jobId } });
}

export async function retryFailedForPost(userId: string, postId: string) {
  const { findOwnedPost } = await import("./post.service");
  await findOwnedPost(userId, postId);
  const failed = await prisma.publishingJob.findMany({ where: { postId, status: "FAILED" } });
  if (!failed.length) throw new ApiError(409, "NOT_RETRYABLE", "No failed jobs to retry.");
  return Promise.all(failed.map((j: { id: string }) => retryJob(userId, j.id)));
}
