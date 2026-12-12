import { prisma } from "@/lib/db/prisma";
import { ApiError, notFound } from "@/lib/utils/api";
import { validateClaims, mergeWarnings, qualityScore } from "@/lib/ai/claim-validator";
import type { Warning } from "@/lib/validation/ai";
import type { z } from "zod";
import type { createPostSchema, updatePostSchema, listPostsSchema } from "@/lib/validation/schemas";
import { getOwnedBusiness } from "./business.service";
import { cancelActiveJobs } from "./publishing.service";

/** Every post lookup goes through the owning business's user, so other users' posts are 404. */
export async function findOwnedPost(userId: string, postId: string) {
  const post = await prisma.post.findFirst({ where: { id: postId, business: { userId } }, include: { business: true } });
  if (!post) throw notFound("Post");
  return post;
}

export function recomputeWarnings(post: { title: string; caption: string; cta: string; hashtags: string[]; warnings: unknown }, business: { keyFacts: string[]; productsServices: string[]; prohibitedPhrases: string[]; description: string }): Warning[] {
  const fresh = validateClaims({ ...post, claims: [] }, business);
  return mergeWarnings(fresh, (post.warnings as Warning[]) ?? [], `${post.title} ${post.caption} ${post.cta}`);
}

/** New posts always start as DRAFT. Approval and publishing are separate state machines. */
export async function createPost(userId: string, input: z.infer<typeof createPostSchema>) {
  const business = await getOwnedBusiness(userId, input.businessId);
  const { warnings: given, qualityScore: _q, ...rest } = input;
  const warnings = recomputeWarnings({ ...input, warnings: given }, business);
  return prisma.post.create({
    data: {
      ...rest, warnings, qualityScore: qualityScore(warnings), approvalStatus: "DRAFT",
      versions: { create: { caption: input.caption, hashtags: input.hashtags, cta: input.cta, reason: "created" } },
    },
  });
}

export async function listPosts(userId: string, q: z.infer<typeof listPostsSchema>) {
  const where = {
    business: { userId },
    ...(q.platform && { platforms: { has: q.platform } }),
    ...(q.approvalStatus && { approvalStatus: q.approvalStatus }),
    ...((q.from || q.to) && { createdAt: { ...(q.from && { gte: q.from }), ...(q.to && { lte: q.to }) } }),
    ...(q.q && { OR: [{ title: { contains: q.q, mode: "insensitive" as const } }, { caption: { contains: q.q, mode: "insensitive" as const } }] }),
  };
  const [items, total] = await Promise.all([
    prisma.post.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { jobs: { select: { id: true, platform: true, status: true, scheduledFor: true } } } }),
    prisma.post.count({ where }),
  ]);
  return { items, total, page: q.page, pageSize: q.pageSize };
}

export async function getPostDetail(userId: string, postId: string) {
  const post = await prisma.post.findFirst({
    where: { id: postId, business: { userId } },
    include: { jobs: { orderBy: { createdAt: "desc" }, include: { logs: { orderBy: { createdAt: "asc" } } } }, approvals: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } }, versions: { orderBy: { createdAt: "desc" }, take: 10 } },
  });
  if (!post) throw notFound("Post");
  return post;
}

/**
 * Editing content invalidates any earlier approval: the post returns to DRAFT and pending jobs are cancelled,
 * so text that nobody approved can never be published.
 */
export async function updatePost(userId: string, postId: string, patch: z.infer<typeof updatePostSchema>) {
  const post = await findOwnedPost(userId, postId);
  const active = await prisma.publishingJob.findMany({ where: { postId, status: { in: ["PROCESSING", "PUBLISHED"] } }, select: { status: true } });
  if (active.some((j: { status: string }) => j.status === "PROCESSING")) throw new ApiError(409, "PUBLISHING_IN_PROGRESS", "This post is being published right now. Try again in a moment.");
  if (active.length) throw new ApiError(409, "ALREADY_PUBLISHED", "Published posts can't be edited. Duplicate it to make a new version.");

  const next = { ...post, ...patch };
  const warnings = recomputeWarnings(next, post.business);
  const wasApproved = post.approvalStatus !== "DRAFT";
  const contentChanged = patch.caption !== undefined || patch.hashtags !== undefined || patch.cta !== undefined || patch.title !== undefined;

  if (wasApproved && contentChanged) await cancelActiveJobs(postId);
  return prisma.$transaction(async (tx) => {
    const updated = await tx.post.update({
      where: { id: postId },
      data: {
        ...patch, warnings, qualityScore: qualityScore(warnings), warningsAcknowledged: false,
        ...(wasApproved && contentChanged && { approvalStatus: "DRAFT", scheduledAt: null }),
      },
    });
    if (contentChanged) await tx.postVersion.create({ data: { postId, caption: updated.caption, hashtags: updated.hashtags, cta: updated.cta, reason: "manual_edit" } });
    if (wasApproved && contentChanged) await tx.approvalHistory.create({ data: { postId, userId, action: "edit", previousStatus: post.approvalStatus, newStatus: "DRAFT", comment: "Content edited, approval reset" } });
    return updated;
  });
}

export async function duplicatePost(userId: string, postId: string) {
  const p = await findOwnedPost(userId, postId);
  return prisma.post.create({
    data: {
      businessId: p.businessId, title: `${p.title} (copy)`, caption: p.caption, hashtags: p.hashtags, cta: p.cta, platforms: p.platforms,
      contentType: p.contentType, tone: p.tone, category: p.category, imagePrompt: p.imagePrompt, qualityScore: p.qualityScore, warnings: p.warnings ?? [],
      approvalStatus: "DRAFT", versions: { create: { caption: p.caption, hashtags: p.hashtags, cta: p.cta, reason: "duplicated" } },
    },
  });
}

export async function deletePost(userId: string, postId: string) {
  await findOwnedPost(userId, postId);
  if (await prisma.publishingJob.findFirst({ where: { postId, status: "PROCESSING" } })) throw new ApiError(409, "PUBLISHING_IN_PROGRESS", "This post is being published right now.");
  await cancelActiveJobs(postId);
  await prisma.post.delete({ where: { id: postId } });
}
