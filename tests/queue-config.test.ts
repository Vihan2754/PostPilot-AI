import { describe, it, expect } from "vitest";
import { JOB_OPTIONS, MAX_ATTEMPTS, BACKOFF_DELAY_MS, queueJobId } from "@/workers/queues/publishing.queue";

describe("queue configuration", () => {
  it("retries with exponential backoff and a bounded number of attempts", () => {
    expect(JOB_OPTIONS.attempts).toBe(MAX_ATTEMPTS);
    expect(MAX_ATTEMPTS).toBeGreaterThan(1);
    expect(JOB_OPTIONS.backoff).toEqual({ type: "exponential", delay: BACKOFF_DELAY_MS });
  });
  it("builds queue ids without ':' (BullMQ rejects them) that change only when attempts change", () => {
    const a = queueJobId({ idempotencyKey: "p1-FACEBOOK-0", attempts: 0 });
    expect(a).not.toContain(":");
    expect(queueJobId({ idempotencyKey: "p1-FACEBOOK-0", attempts: 0 })).toBe(a);
    expect(queueJobId({ idempotencyKey: "p1-FACEBOOK-0", attempts: 3 })).not.toBe(a);
  });
});
