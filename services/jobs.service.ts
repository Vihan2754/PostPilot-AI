import { prisma } from "@/lib/db/prisma";
import { notFound } from "@/lib/utils/api";
import type { z } from "zod";
import type { listJobsSchema } from "@/lib/validation/schemas";

export async function listJobs(userId: string, q: z.infer<typeof listJobsSchema>) {
  const where = {
    post: { business: { userId }, ...(q.q && { OR: [{ title: { contains: q.q, mode: "insensitive" as const } }, { caption: { contains: q.q, mode: "insensitive" as const } }] }) },
    ...(q.status && { status: q.status }),
    ...(q.platform && { platform: q.platform }),
  };
  const [items, total] = await Promise.all([
    prisma.publishingJob.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { post: { select: { id: true, title: true } } } }),
    prisma.publishingJob.count({ where }),
  ]);
  return { items, total, page: q.page, pageSize: q.pageSize };
}

export async function getJob(userId: string, id: string) {
  const job = await prisma.publishingJob.findFirst({ where: { id, post: { business: { userId } } }, include: { post: { select: { id: true, title: true } }, logs: { orderBy: { createdAt: "asc" } } } });
  if (!job) throw notFound("Job");
  return job;
}
