import { prisma } from "@/lib/db/prisma";
import { ApiError } from "@/lib/utils/api";
import { requiresManualReview } from "@/lib/ai/claim-validator";
import { findOwnedPost, recomputeWarnings } from "./post.service";
import { cancelActiveJobs } from "./publishing.service";

type Status = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
const ALLOWED: Record<string, { from: Status[]; to: Status }> = {
  submit: { from: ["DRAFT", "REJECTED"], to: "PENDING_APPROVAL" },
  approve: { from: ["PENDING_APPROVAL"], to: "APPROVED" },
  reject: { from: ["PENDING_APPROVAL"], to: "REJECTED" },
};

/**
 * One guarded transition: the UPDATE only matches if the post is still in the expected status, so two
 * simultaneous clicks cannot both succeed. The history row is written in the same transaction.
 */
async function transition(userId: string, postId: string, action: keyof typeof ALLOWED, extra: { comment?: string; data?: Record<string, unknown> } = {}) {
  const rule = ALLOWED[action];
  const post = await findOwnedPost(userId, postId);
  if (!rule.from.includes(post.approvalStatus)) throw new ApiError(409, "INVALID_TRANSITION", `A post that is ${post.approvalStatus} can't be ${action === "submit" ? "submitted" : action + "d"}.`);
  return prisma.$transaction(async (tx) => {
    const res = await tx.post.updateMany({ where: { id: postId, approvalStatus: post.approvalStatus }, data: { approvalStatus: rule.to, ...extra.data } });
    if (res.count === 0) throw new ApiError(409, "INVALID_TRANSITION", "The post changed while you were working. Reload and try again.");
    await tx.approvalHistory.create({ data: { postId, userId, action, previousStatus: post.approvalStatus, newStatus: rule.to, comment: extra.comment } });
    return { ...post, approvalStatus: rule.to };
  });
}

export const submitForApproval = (userId: string, postId: string) => transition(userId, postId, "submit");

export async function approvePost(userId: string, postId: string, opts: { acknowledgeWarnings: boolean; comment?: string }) {
  const post = await findOwnedPost(userId, postId);
  // Re-run validation now: stored warnings could be stale if the business facts changed after generation.
  const warnings = recomputeWarnings(post, post.business);
  const needsReview = requiresManualReview(warnings);
  if (needsReview && !opts.acknowledgeWarnings) {
    throw new ApiError(422, "WARNINGS_NOT_ACKNOWLEDGED", "This post has unsupported claims. Fix them, or confirm you have checked them, before approving.", warnings);
  }
  return transition(userId, postId, "approve", { comment: opts.comment, data: { warnings, warningsAcknowledged: needsReview } });
}

export async function rejectPost(userId: string, postId: string, reason: string) {
  const res = await transition(userId, postId, "reject", { comment: reason });
  await cancelActiveJobs(postId); // a rejected post must not stay scheduled
  return res;
}

export async function approvalHistory(userId: string, postId: string) {
  await findOwnedPost(userId, postId);
  return prisma.approvalHistory.findMany({ where: { postId }, orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } });
}
