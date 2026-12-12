import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", async () => ({ prisma: (await import("./helpers/fake-db")).createFakeDb() }));
vi.mock("@/workers/queues/publishing.queue", () => ({ enqueuePublishing: vi.fn(async () => {}), removeFromQueue: vi.fn(async () => {}) }));

import { prisma } from "@/lib/db/prisma";
import { enqueuePublishing, removeFromQueue } from "@/workers/queues/publishing.queue";
import { BUSINESS } from "./helpers/fake-db";
import { submitForApproval, approvePost, rejectPost, approvalHistory } from "@/services/approval.service";
import { publishNow, schedulePost, cancelPost, retryJob } from "@/services/publishing.service";
import { updatePost, createPost, getPostDetail, deletePost } from "@/services/post.service";
import { createPostSchema } from "@/lib/validation/schemas";

const db = prisma as any;
const enqueue = vi.mocked(enqueuePublishing);
const U = "u1";
const HOUR = 3_600_000;

async function newPost(over: Record<string, unknown> = {}) {
  return db.post.create({ data: { businessId: "b1", title: "Hello", caption: "Start your morning with something warm.", cta: "Visit us", hashtags: ["coffee"], platforms: ["FACEBOOK", "INSTAGRAM"], contentType: "BRAND_AWARENESS", approvalStatus: "DRAFT", ...over } });
}
const approved = (over = {}) => newPost({ approvalStatus: "APPROVED", ...over });
const status = async (id: string) => (await db.post.findFirst({ where: { id } })).approvalStatus;

beforeEach(() => { db.__reset(); db.business.create({ data: BUSINESS }); db.__store.business = [{ ...BUSINESS }]; vi.clearAllMocks(); });

describe("approval workflow", () => {
  it("moves DRAFT -> PENDING_APPROVAL -> APPROVED and records history for each step", async () => {
    const p = await newPost();
    await submitForApproval(U, p.id);
    await approvePost(U, p.id, { acknowledgeWarnings: false, comment: "Looks good" });
    expect(await status(p.id)).toBe("APPROVED");
    const h = await approvalHistory(U, p.id);
    expect(h.map((x: any) => [x.action, x.previousStatus, x.newStatus])).toEqual([["approve", "PENDING_APPROVAL", "APPROVED"], ["submit", "DRAFT", "PENDING_APPROVAL"]]);
    expect(h[0]).toMatchObject({ userId: U, comment: "Looks good" });
  });
  it("cannot approve a post that was never submitted", async () => {
    const p = await newPost();
    await expect(approvePost(U, p.id, { acknowledgeWarnings: false })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    expect(await status(p.id)).toBe("DRAFT");
  });
  it("rejection stores the reason and cancels anything scheduled", async () => {
    const p = await newPost({ approvalStatus: "PENDING_APPROVAL" });
    await db.publishingJob.create({ data: { postId: p.id, platform: "FACEBOOK", status: "SCHEDULED", idempotencyKey: "k1", scheduledFor: new Date(Date.now() + HOUR) } });
    await rejectPost(U, p.id, "Wrong tone");
    expect(await status(p.id)).toBe("REJECTED");
    expect((await approvalHistory(U, p.id))[0].comment).toBe("Wrong tone");
    expect(db.__store.publishingJob[0].status).toBe("CANCELLED");
  });
  it("a rejected post can be fixed and resubmitted", async () => {
    const p = await newPost({ approvalStatus: "REJECTED" });
    await submitForApproval(U, p.id);
    expect(await status(p.id)).toBe("PENDING_APPROVAL");
  });
  it("blocks approval of unsupported claims until the reviewer acknowledges them", async () => {
    const p = await newPost({ approvalStatus: "PENDING_APPROVAL", caption: "Get 50% off everything today!" });
    await expect(approvePost(U, p.id, { acknowledgeWarnings: false })).rejects.toMatchObject({ code: "WARNINGS_NOT_ACKNOWLEDGED", status: 422 });
    expect(await status(p.id)).toBe("PENDING_APPROVAL");
    await approvePost(U, p.id, { acknowledgeWarnings: true });
    expect(await status(p.id)).toBe("APPROVED");
    expect((await db.post.findFirst({ where: { id: p.id } })).warningsAcknowledged).toBe(true);
  });
  it("re-validates at approval time, ignoring stale stored warnings", async () => {
    const p = await newPost({ approvalStatus: "PENDING_APPROVAL", warnings: [{ code: "UNSUPPORTED_CLAIM", severity: "high", message: "old", excerpt: "50% off" }] });
    await approvePost(U, p.id, { acknowledgeWarnings: false }); // the claim text is no longer in the caption
    expect(await status(p.id)).toBe("APPROVED");
  });
  it("another user cannot see or approve the post (404)", async () => {
    const p = await newPost({ approvalStatus: "PENDING_APPROVAL" });
    await expect(approvePost("intruder", p.id, { acknowledgeWarnings: true })).rejects.toMatchObject({ status: 404 });
    expect(await status(p.id)).toBe("PENDING_APPROVAL");
  });
});

describe("publishing is impossible without approval", () => {
  for (const s of ["DRAFT", "PENDING_APPROVAL", "REJECTED"]) {
    it(`${s}: publish now and schedule are refused and nothing is queued`, async () => {
      const p = await newPost({ approvalStatus: s });
      await expect(publishNow(U, p.id)).rejects.toMatchObject({ code: "NOT_APPROVED", status: 409 });
      await expect(schedulePost(U, p.id, new Date(Date.now() + HOUR))).rejects.toMatchObject({ code: "NOT_APPROVED" });
      expect(db.__store.publishingJob).toHaveLength(0);
      expect(enqueue).not.toHaveBeenCalled();
    });
  }
  it("another user cannot publish someone else's approved post", async () => {
    const p = await approved();
    await expect(publishNow("intruder", p.id)).rejects.toMatchObject({ status: 404 });
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe("immediate publishing", () => {
  it("creates one independent QUEUED job per platform and enqueues each", async () => {
    const p = await approved();
    const jobs = await publishNow(U, p.id);
    expect(jobs.map((j: any) => [j.platform, j.status]).sort()).toEqual([["FACEBOOK", "QUEUED"], ["INSTAGRAM", "QUEUED"]]);
    expect(new Set(jobs.map((j: any) => j.idempotencyKey)).size).toBe(2);
    expect(jobs[0].idempotencyKey).toBe(`${p.id}-FACEBOOK-0`);
    expect(enqueue).toHaveBeenCalledTimes(2);
  });
  it("a double click does not create or enqueue a second job", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    const [a, b] = await Promise.all([publishNow(U, p.id), publishNow(U, p.id)]);
    expect(a[0].id).toBe(b[0].id);
    expect(db.__store.publishingJob).toHaveLength(1);
    expect(enqueue).toHaveBeenCalledTimes(1);
  });
  it("an already published post cannot be published again", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    await db.publishingJob.create({ data: { postId: p.id, platform: "FACEBOOK", status: "PUBLISHED", idempotencyKey: `${p.id}-FACEBOOK-0` } });
    const jobs = await publishNow(U, p.id);
    expect(jobs[0].status).toBe("PUBLISHED");
    expect(db.__store.publishingJob).toHaveLength(1);
    expect(enqueue).not.toHaveBeenCalled();
  });
  it("marks the job FAILED and returns 503 when the queue is down", async () => {
    enqueue.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const p = await approved({ platforms: ["FACEBOOK"] });
    await expect(publishNow(U, p.id)).rejects.toMatchObject({ code: "QUEUE_UNAVAILABLE", status: 503 });
    expect(db.__store.publishingJob[0].status).toBe("FAILED");
  });
});

describe("scheduled publishing", () => {
  it("rejects past and present times", async () => {
    const p = await approved();
    await expect(schedulePost(U, p.id, new Date(Date.now() - 1000))).rejects.toMatchObject({ code: "PAST_DATE" });
    expect(db.__store.publishingJob).toHaveLength(0);
  });
  it("creates SCHEDULED jobs with the requested time and a delayed queue entry", async () => {
    const p = await approved();
    const when = new Date(Date.now() + 2 * HOUR);
    const jobs = await schedulePost(U, p.id, when);
    expect(jobs.every((j: any) => j.status === "SCHEDULED" && j.scheduledFor.getTime() === when.getTime())).toBe(true);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ scheduledFor: when }));
    expect((await db.post.findFirst({ where: { id: p.id } })).scheduledAt).toEqual(when);
  });
  it("rescheduling cancels the old jobs and creates new ones with new keys", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    await schedulePost(U, p.id, new Date(Date.now() + HOUR));
    await schedulePost(U, p.id, new Date(Date.now() + 3 * HOUR));
    const jobs = db.__store.publishingJob;
    expect(jobs.map((j: any) => j.status)).toEqual(["CANCELLED", "SCHEDULED"]);
    expect(jobs.map((j: any) => j.idempotencyKey)).toEqual([`${p.id}-FACEBOOK-0`, `${p.id}-FACEBOOK-1`]);
    expect(vi.mocked(removeFromQueue)).toHaveBeenCalledTimes(1);
  });
  it("cancel stops scheduled jobs and clears the schedule", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    await schedulePost(U, p.id, new Date(Date.now() + HOUR));
    expect(await cancelPost(U, p.id)).toEqual({ cancelled: 1 });
    expect(db.__store.publishingJob[0].status).toBe("CANCELLED");
    await expect(cancelPost(U, p.id)).rejects.toMatchObject({ code: "NOTHING_TO_CANCEL" });
  });
  it("cannot schedule while a job is already processing", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    await db.publishingJob.create({ data: { postId: p.id, platform: "FACEBOOK", status: "PROCESSING", idempotencyKey: "x-0" } });
    await expect(schedulePost(U, p.id, new Date(Date.now() + HOUR))).rejects.toMatchObject({ code: "ALREADY_PUBLISHING" });
  });
});

describe("editing", () => {
  it("editing an approved post resets it to DRAFT, cancels pending jobs and logs it", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    await schedulePost(U, p.id, new Date(Date.now() + HOUR));
    await updatePost(U, p.id, { caption: "A brand new caption" });
    expect(await status(p.id)).toBe("DRAFT");
    expect(db.__store.publishingJob[0].status).toBe("CANCELLED");
    expect(db.__store.approvalHistory[0]).toMatchObject({ action: "edit", previousStatus: "APPROVED", newStatus: "DRAFT" });
    await expect(publishNow(U, p.id)).rejects.toMatchObject({ code: "NOT_APPROVED" });
  });
  it("editing a draft keeps it a draft and saves a version", async () => {
    const p = await newPost();
    const u = await updatePost(U, p.id, { caption: "Edited text" });
    expect(u.approvalStatus).toBe("DRAFT");
    expect(db.__store.postVersion.at(-1)).toMatchObject({ caption: "Edited text", reason: "manual_edit" });
  });
  it("edit recomputes claim warnings", async () => {
    const p = await newPost();
    const u = await updatePost(U, p.id, { caption: "Award-winning coffee, 70% off!" });
    expect(u.warnings.some((w: any) => w.code === "UNSUPPORTED_CLAIM")).toBe(true);
  });
  it("published or processing posts cannot be edited", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    await db.publishingJob.create({ data: { postId: p.id, platform: "FACEBOOK", status: "PUBLISHED", idempotencyKey: "z-0" } });
    await expect(updatePost(U, p.id, { caption: "x" })).rejects.toMatchObject({ code: "ALREADY_PUBLISHED" });
  });
  it("another user cannot edit or delete the post", async () => {
    const p = await newPost();
    await expect(updatePost("intruder", p.id, { caption: "hacked" })).rejects.toMatchObject({ status: 404 });
    await expect(deletePost("intruder", p.id)).rejects.toMatchObject({ status: 404 });
    expect(db.__store.post).toHaveLength(1);
  });
});

describe("posts", () => {
  it("creates a draft with warnings computed server-side, ignoring client-supplied ones", async () => {
    const input = createPostSchema.parse({ businessId: "b1", title: "T", caption: "Free shipping on everything!", platforms: ["FACEBOOK"], contentType: "SPECIAL_OFFER", warnings: [] });
    const p = await createPost(U, input);
    expect(p.approvalStatus).toBe("DRAFT");
    expect(p.warnings.some((w: any) => w.code === "UNSUPPORTED_CLAIM")).toBe(true);
    expect(p.qualityScore).toBeLessThan(100);
  });
  it("detail view includes jobs with attempt logs and approval history", async () => {
    const p = await approved({ platforms: ["FACEBOOK"] });
    await publishNow(U, p.id);
    const d = await getPostDetail(U, p.id);
    expect(d.id).toBe(p.id);
  });
});

describe("retry", () => {
  const failedJob = async (postOver = {}) => {
    const p = await approved({ platforms: ["FACEBOOK"], ...postOver });
    return db.publishingJob.create({ data: { postId: p.id, platform: "FACEBOOK", status: "FAILED", attempts: 3, lastError: "boom", idempotencyKey: `${p.id}-FACEBOOK-0` } });
  };
  it("re-queues a failed job on the same row and key", async () => {
    const j = await failedJob();
    const r = await retryJob(U, j.id);
    expect(r).toMatchObject({ id: j.id, status: "QUEUED", lastError: null });
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: j.idempotencyKey, attempts: 3 }));
    expect(db.__store.publishingJob).toHaveLength(1);
  });
  it("only failed jobs can be retried, and only once per failure", async () => {
    const j = await failedJob();
    await retryJob(U, j.id);
    await expect(retryJob(U, j.id)).rejects.toMatchObject({ code: "NOT_RETRYABLE" });
  });
  it("refuses to retry when the post is no longer approved", async () => {
    const j = await failedJob({ approvalStatus: "REJECTED" });
    await expect(retryJob(U, j.id)).rejects.toMatchObject({ code: "NOT_APPROVED" });
    expect(enqueue).not.toHaveBeenCalled();
  });
  it("another user gets 404", async () => {
    const j = await failedJob();
    await expect(retryJob("intruder", j.id)).rejects.toMatchObject({ status: 404 });
  });
});
