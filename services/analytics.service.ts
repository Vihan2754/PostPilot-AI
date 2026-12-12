import { addWeeks, startOfWeek, format } from "date-fns";
import { prisma } from "@/lib/db/prisma";
import type { z } from "zod";
import type { calendarSchema } from "@/lib/validation/schemas";

const APPROVAL = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED"] as const;
const PLATFORMS = ["FACEBOOK", "INSTAGRAM"] as const;
const JOB_STATUSES = [
  "QUEUED",
  "SCHEDULED",
  "PROCESSING",
  "PUBLISHED",
  "FAILED",
  "CANCELLED",
] as const;
const WEEKS = 8;

/** Every number here comes from a database query scoped to the signed-in user's businesses. */
export async function getDashboardStats(userId: string, now = new Date()) {
  const mine = { business: { userId } };
  const myJobs = { post: mine };

  const [total, ...rest] = await Promise.all([
    prisma.post.count({ where: mine }),
    ...APPROVAL.map((s) =>
      prisma.post.count({ where: { ...mine, approvalStatus: s } }),
    ),
    ...PLATFORMS.map((p) =>
      prisma.post.count({ where: { ...mine, platforms: { has: p } } }),
    ),
    ...JOB_STATUSES.map((s) =>
      prisma.publishingJob.count({ where: { ...myJobs, status: s } }),
    ),
  ]);
  const approval = Object.fromEntries(
    APPROVAL.map((s, i) => [s, rest[i]]),
  ) as Record<(typeof APPROVAL)[number], number>;
  const platform = Object.fromEntries(
    PLATFORMS.map((p, i) => [p, rest[APPROVAL.length + i]]),
  ) as Record<(typeof PLATFORMS)[number], number>;
  const jobs = Object.fromEntries(
    JOB_STATUSES.map((s, i) => [
      s,
      rest[APPROVAL.length + PLATFORMS.length + i],
    ]),
  ) as Record<(typeof JOB_STATUSES)[number], number>;

  // "posts" that are scheduled / published count each post once even if it has two platform jobs
  const distinctPosts = async (status: (typeof JOB_STATUSES)[number]) => {
    const publishingJobs = await prisma.publishingJob.findMany({
      where: { ...myJobs, status },
      select: { postId: true },
    });

    return new Set(publishingJobs.map((job) => job.postId)).size;
  };
  const [scheduledPosts, publishedPosts] = await Promise.all([
    distinctPosts("SCHEDULED"),
    distinctPosts("PUBLISHED"),
  ]);

  const finished = jobs.PUBLISHED + jobs.FAILED;
  const since = startOfWeek(addWeeks(now, -(WEEKS - 1)), { weekStartsOn: 1 });
  const [createdPosts, doneJobs] = await Promise.all([
    prisma.post.findMany({
      where: { ...mine, createdAt: { gte: since } },
      select: { createdAt: true },
    }),
    prisma.publishingJob.findMany({
      where: {
        ...myJobs,
        status: { in: ["PUBLISHED", "FAILED"] },
        completedAt: { gte: since },
      },
      select: { status: true, completedAt: true },
    }),
  ]);
  const weekly = Array.from({ length: WEEKS }, (_, i) => {
    const start = addWeeks(since, i);
    return {
      key: start.getTime(),
      week: format(start, "d MMM"),
      created: 0,
      published: 0,
      failed: 0,
    };
  });
  const bucket = (d: Date) => {
    const k = startOfWeek(d, { weekStartsOn: 1 }).getTime();
    return weekly.find((w) => w.key === k);
  };
  for (const p of createdPosts) {
    const b = bucket(new Date(p.createdAt));
    if (b) b.created++;
  }
  for (const j of doneJobs) {
    const b = j.completedAt && bucket(new Date(j.completedAt));
    if (b) j.status === "PUBLISHED" ? b.published++ : b.failed++;
  }

  return {
    counts: {
      total,
      draft: approval.DRAFT,
      pendingApproval: approval.PENDING_APPROVAL,
      approved: approval.APPROVED,
      rejected: approval.REJECTED,
      scheduled: scheduledPosts,
      published: publishedPosts,
      failedJobs: jobs.FAILED,
    },
    statusDistribution: [
      { name: "Draft", value: approval.DRAFT },
      { name: "Pending", value: approval.PENDING_APPROVAL },
      { name: "Approved", value: approval.APPROVED },
      { name: "Rejected", value: approval.REJECTED },
    ],
    platformDistribution: [
      { name: "Facebook", value: platform.FACEBOOK },
      { name: "Instagram", value: platform.INSTAGRAM },
    ],
    publishSummary: {
      published: jobs.PUBLISHED,
      failed: jobs.FAILED,
      inFlight: jobs.QUEUED + jobs.SCHEDULED + jobs.PROCESSING,
      cancelled: jobs.CANCELLED,
      successRate: finished
        ? Math.round((jobs.PUBLISHED / finished) * 100)
        : null,
    },
    weekly: weekly.map(({ key: _k, ...w }) => w),
  };
}

export async function getDashboardActivity(userId: string, now = new Date()) {
  const mine = { business: { userId } };
  const [recentPosts, upcoming, recentJobs] = await Promise.all([
    prisma.post.findMany({
      where: mine,
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: {
        id: true,
        title: true,
        approvalStatus: true,
        platforms: true,
        updatedAt: true,
      },
    }),
    prisma.publishingJob.findMany({
      where: { post: mine, status: "SCHEDULED", scheduledFor: { gte: now } },
      orderBy: { scheduledFor: "asc" },
      take: 5,
      include: { post: { select: { id: true, title: true } } },
    }),
    prisma.publishingJob.findMany({
      where: { post: mine, status: { in: ["PUBLISHED", "FAILED"] } },
      orderBy: { completedAt: "desc" },
      take: 6,
      include: { post: { select: { id: true, title: true } } },
    }),
  ]);
  return { recentPosts, upcoming, recentJobs };
}

export async function getCalendar(
  userId: string,
  q: z.infer<typeof calendarSchema>,
) {
  const jobs = await prisma.publishingJob.findMany({
    where: {
      post: { business: { userId } },
      status: {
        in: ["SCHEDULED", "QUEUED", "PROCESSING", "PUBLISHED", "FAILED"],
      },
      ...(q.platform && { platform: q.platform }),
      OR: [
        { scheduledFor: { gte: q.from, lte: q.to } },
        { status: "PUBLISHED", completedAt: { gte: q.from, lte: q.to } },
      ],
    },
    include: { post: { select: { id: true, title: true } } },
  });
  return jobs.map(
    (j: {
      id: string;
      platform: string;
      status: string;
      scheduledFor: Date | null;
      completedAt: Date | null;
      post: { id: string; title: string };
    }) => ({
      id: j.id,
      postId: j.post.id,
      title: j.post.title,
      platform: j.platform,
      status: j.status,
      at:
        (j.status === "PUBLISHED" ? j.completedAt : j.scheduledFor) ??
        j.scheduledFor ??
        j.completedAt,
    }),
  );
}
