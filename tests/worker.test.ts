import { describe, it, expect, vi, beforeEach } from "vitest";
import { createFakeDb } from "./helpers/fake-db";
import { processPublishingJob, NonRetryableError, STALE_PROCESSING_MS, type Db } from "@/workers/process-publishing-job";
import { MockPublishingProvider } from "@/providers/publishing/mock-publishing.provider";
import type { PublishingProvider } from "@/providers/publishing/publishing-provider.interface";

const fake = createFakeDb() as any;
const db = fake as unknown as Db;
const spyProvider = () => { const p = new MockPublishingProvider(); const publish = vi.spyOn(p, "publish"); return { p: p as PublishingProvider, publish }; };

async function setup(caption = "Plain caption", jobOver: Record<string, unknown> = {}, postOver: Record<string, unknown> = {}) {
  const post = await fake.post.create({ data: { businessId: "b1", title: "T", caption, platforms: ["FACEBOOK"], contentType: "ENGAGEMENT", approvalStatus: "APPROVED", ...postOver } });
  const job = await fake.publishingJob.create({ data: { postId: post.id, platform: "FACEBOOK", status: "QUEUED", idempotencyKey: `${post.id}-FACEBOOK-0`, ...jobOver } });
  return { post, job };
}
const row = (id: string) => fake.__store.publishingJob.find((j: any) => j.id === id);
const logs = () => fake.__store.publishingLog;
beforeEach(() => fake.__reset());

describe("successful publish", () => {
  it("marks the job PUBLISHED, stores the simulated response and writes a log", async () => {
    const { job } = await setup();
    const { p } = spyProvider();
    expect(await processPublishingJob(db, p, job.id, { isFinalAttempt: false })).toBe("published");
    expect(row(job.id)).toMatchObject({ status: "PUBLISHED", attempts: 1, lastError: null });
    expect(row(job.id).completedAt).toBeInstanceOf(Date);
    expect(row(job.id).startedAt).toBeInstanceOf(Date);
    expect(row(job.id).providerResponse).toMatchObject({ simulated: true, provider: "mock", code: "SIMULATED_OK" });
    expect(logs()).toHaveLength(1);
    expect(logs()[0]).toMatchObject({ success: true, attempt: 1 });
  });
  it("also processes SCHEDULED jobs", async () => {
    const { job } = await setup("Plain", { status: "SCHEDULED", scheduledFor: new Date() });
    expect(await processPublishingJob(db, spyProvider().p, job.id, { isFinalAttempt: false })).toBe("published");
  });
  it("passes the idempotency key to the provider", async () => {
    const { job } = await setup();
    const { p, publish } = spyProvider();
    await processPublishingJob(db, p, job.id, { isFinalAttempt: false });
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: job.idempotencyKey, platform: "FACEBOOK", attempt: 1 }));
  });
  it("never produces a real-looking URL or claims real publication", async () => {
    const r = await new MockPublishingProvider().publish({ idempotencyKey: "k", platform: "INSTAGRAM", caption: "hi", hashtags: [], cta: "", attempt: 1 });
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).toContain("Simulated publish. Nothing was posted to Instagram.");
  });
});

describe("idempotency and duplicate prevention", () => {
  it("delivering the same job twice calls the provider once", async () => {
    const { job } = await setup();
    const { p, publish } = spyProvider();
    expect(await processPublishingJob(db, p, job.id, { isFinalAttempt: false })).toBe("published");
    expect(await processPublishingJob(db, p, job.id, { isFinalAttempt: false })).toBe("skipped");
    expect(publish).toHaveBeenCalledTimes(1);
    expect(logs()).toHaveLength(1);
  });
  it("two workers racing on one job: exactly one publishes", async () => {
    const { job } = await setup();
    const { p, publish } = spyProvider();
    const out = await Promise.all([processPublishingJob(db, p, job.id, { isFinalAttempt: false }), processPublishingJob(db, p, job.id, { isFinalAttempt: false })]);
    expect(out.sort()).toEqual(["published", "skipped"]);
    expect(publish).toHaveBeenCalledTimes(1);
  });
  it("cancelled jobs are skipped even if the queue still delivers them", async () => {
    const { job } = await setup("Plain", { status: "CANCELLED" });
    const { p, publish } = spyProvider();
    expect(await processPublishingJob(db, p, job.id, { isFinalAttempt: false })).toBe("skipped");
    expect(publish).not.toHaveBeenCalled();
  });
  it("a fresh PROCESSING job is left alone, a stale one is reclaimed after a worker crash", async () => {
    const now = new Date();
    const fresh = await setup("Plain", { status: "PROCESSING", startedAt: new Date(now.getTime() - 60_000) });
    const stale = await setup("Plain", { status: "PROCESSING", startedAt: new Date(now.getTime() - STALE_PROCESSING_MS - 1000) });
    const { p } = spyProvider();
    expect(await processPublishingJob(db, p, fresh.job.id, { isFinalAttempt: false, now })).toBe("skipped");
    expect(await processPublishingJob(db, p, stale.job.id, { isFinalAttempt: false, now })).toBe("published");
  });
});

describe("approval is re-checked inside the worker", () => {
  for (const s of ["DRAFT", "PENDING_APPROVAL", "REJECTED"]) {
    it(`post became ${s} after the job was created: provider is never called`, async () => {
      const { job } = await setup("Plain", {}, { approvalStatus: s });
      const { p, publish } = spyProvider();
      await expect(processPublishingJob(db, p, job.id, { isFinalAttempt: false })).rejects.toBeInstanceOf(NonRetryableError);
      expect(publish).not.toHaveBeenCalled();
      expect(row(job.id)).toMatchObject({ status: "FAILED" });
      expect(row(job.id).lastError).toContain(s);
    });
  }
});

describe("retry behaviour", () => {
  it("a retryable failure goes back to QUEUED with the error and throws so BullMQ retries", async () => {
    const { job } = await setup("Hello [simulate-fail]");
    await expect(processPublishingJob(db, spyProvider().p, job.id, { isFinalAttempt: false })).rejects.toThrow("temporarily unavailable");
    expect(row(job.id)).toMatchObject({ status: "QUEUED", attempts: 1 });
    expect(row(job.id).lastError).toContain("temporarily unavailable");
    expect(logs()[0]).toMatchObject({ success: false, attempt: 1 });
  });
  it("flaky: fails on attempt 1, then succeeds on attempt 2 with both attempts logged", async () => {
    const { job } = await setup("Hello [simulate-flaky]");
    const { p } = spyProvider();
    await expect(processPublishingJob(db, p, job.id, { isFinalAttempt: false })).rejects.toThrow();
    expect(await processPublishingJob(db, p, job.id, { isFinalAttempt: false })).toBe("published");
    expect(row(job.id)).toMatchObject({ status: "PUBLISHED", attempts: 2, lastError: null });
    expect(logs().map((l: any) => [l.attempt, l.success])).toEqual([[1, false], [2, true]]);
  });
  it("after the final attempt the job ends FAILED and keeps the last error", async () => {
    const { job } = await setup("Hello [simulate-fail]");
    const { p } = spyProvider();
    await expect(processPublishingJob(db, p, job.id, { isFinalAttempt: false })).rejects.toThrow();
    await expect(processPublishingJob(db, p, job.id, { isFinalAttempt: false })).rejects.toThrow();
    expect(await processPublishingJob(db, p, job.id, { isFinalAttempt: true })).toBe("failed");
    expect(row(job.id)).toMatchObject({ status: "FAILED", attempts: 3 });
    expect(row(job.id).lastError).toBeTruthy();
    expect(logs()).toHaveLength(3);
  });
  it("a non-retryable failure fails immediately without further attempts", async () => {
    const { job } = await setup("Hello [simulate-reject]");
    await expect(processPublishingJob(db, spyProvider().p, job.id, { isFinalAttempt: false })).rejects.toBeInstanceOf(NonRetryableError);
    expect(row(job.id)).toMatchObject({ status: "FAILED", attempts: 1 });
  });
  it("a provider that throws is treated as a retryable failure", async () => {
    const { job } = await setup();
    const boom: PublishingProvider = { name: "x", isSimulated: true, publish: async () => { throw new Error("socket hang up"); } };
    await expect(processPublishingJob(db, boom, job.id, { isFinalAttempt: false })).rejects.toThrow("socket hang up");
    expect(row(job.id).status).toBe("QUEUED");
  });
  it("a missing job is skipped quietly", async () => {
    expect(await processPublishingJob(db, spyProvider().p, "nope", { isFinalAttempt: false })).toBe("skipped");
  });
});
