import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/prisma", async () => ({ prisma: (await import("./helpers/fake-db")).createFakeDb() }));
import { prisma } from "@/lib/db/prisma";
import { getDashboardStats, getDashboardActivity, getCalendar } from "@/services/analytics.service";
import { calendarSchema } from "@/lib/validation/schemas";

const db = prisma as any;
const NOW = new Date("2026-12-12T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

async function post(businessId: string, over: Record<string, unknown> = {}) {
  return db.post.create({ data: { businessId, title: "P", caption: "c", platforms: ["FACEBOOK"], contentType: "ENGAGEMENT", ...over } });
}
const job = (postId: string, over: Record<string, unknown> = {}) => db.publishingJob.create({ data: { postId, platform: "FACEBOOK", idempotencyKey: `${postId}-${Math.random()}`, ...over } });

beforeEach(() => {
  db.__reset();
  db.__store.business = [{ id: "bA", userId: "A" }, { id: "bB", userId: "B" }];
});

describe("dashboard stats come from the database and are scoped to the user", () => {
  it("returns zeros for a new account", async () => {
    const s = await getDashboardStats("A", NOW);
    expect(s.counts).toMatchObject({ total: 0, draft: 0, pendingApproval: 0, approved: 0, scheduled: 0, published: 0, failedJobs: 0 });
    expect(s.publishSummary.successRate).toBeNull();
    expect(s.weekly).toHaveLength(8);
  });
  it("counts posts by approval status and platform", async () => {
    await post("bA", { approvalStatus: "DRAFT" });
    await post("bA", { approvalStatus: "DRAFT", platforms: ["FACEBOOK", "INSTAGRAM"] });
    await post("bA", { approvalStatus: "PENDING_APPROVAL", platforms: ["INSTAGRAM"] });
    await post("bA", { approvalStatus: "APPROVED" });
    await post("bA", { approvalStatus: "REJECTED" });
    const s = await getDashboardStats("A", NOW);
    expect(s.counts).toMatchObject({ total: 5, draft: 2, pendingApproval: 1, approved: 1, rejected: 1 });
    expect(s.statusDistribution.map((x) => x.value)).toEqual([2, 1, 1, 1]);
    expect(s.platformDistribution).toEqual([{ name: "Facebook", value: 4 }, { name: "Instagram", value: 2 }]);
  });
  it("counts scheduled and published posts once even with two platform jobs, and failed jobs individually", async () => {
    const p1 = await post("bA", { approvalStatus: "APPROVED", platforms: ["FACEBOOK", "INSTAGRAM"] });
    await job(p1.id, { status: "PUBLISHED", platform: "FACEBOOK", completedAt: NOW });
    await job(p1.id, { status: "PUBLISHED", platform: "INSTAGRAM", completedAt: NOW });
    const p2 = await post("bA", { approvalStatus: "APPROVED" });
    await job(p2.id, { status: "SCHEDULED", scheduledFor: day(2) });
    const p3 = await post("bA", { approvalStatus: "APPROVED" });
    await job(p3.id, { status: "FAILED", completedAt: NOW });
    await job(p3.id, { status: "FAILED", platform: "INSTAGRAM", completedAt: NOW });
    const s = await getDashboardStats("A", NOW);
    expect(s.counts).toMatchObject({ published: 1, scheduled: 1, failedJobs: 2 });
    expect(s.publishSummary).toMatchObject({ published: 2, failed: 2, successRate: 50, inFlight: 1 });
  });
  it("never includes another user's data", async () => {
    const mine = await post("bA");
    const theirs = await post("bB", { approvalStatus: "APPROVED" });
    await job(theirs.id, { status: "PUBLISHED", completedAt: NOW });
    await job(theirs.id, { status: "FAILED", completedAt: NOW });
    const s = await getDashboardStats("A", NOW);
    expect(s.counts).toMatchObject({ total: 1, approved: 0, published: 0, failedJobs: 0 });
    const a = await getDashboardActivity("A", NOW);
    expect(a.recentPosts.map((p: any) => p.id)).toEqual([mine.id]);
    expect(a.recentJobs).toHaveLength(0);
  });
  it("puts activity into the right weekly bucket", async () => {
    const p = await post("bA", { createdAt: NOW });
    await post("bA", { createdAt: day(-70) }); // older than 8 weeks: excluded from the chart
    await job(p.id, { status: "PUBLISHED", completedAt: NOW });
    await job(p.id, { status: "FAILED", platform: "INSTAGRAM", completedAt: day(-8) });
    const s = await getDashboardStats("A", NOW);
    const last = s.weekly.at(-1)!;
    expect(last).toMatchObject({ created: 1, published: 1, failed: 0 });
    expect(s.weekly.at(-2)).toMatchObject({ failed: 1 });
    expect(s.weekly.reduce((n, w) => n + w.created, 0)).toBe(1);
    expect(s.counts.total).toBe(2); // ...but still counted in the total
  });
});

describe("dashboard activity", () => {
  it("lists upcoming scheduled jobs soonest first and hides past or cancelled ones", async () => {
    const p = await post("bA", { approvalStatus: "APPROVED" });
    await job(p.id, { status: "SCHEDULED", scheduledFor: day(1) });
    await job(p.id, { status: "SCHEDULED", scheduledFor: day(3), platform: "INSTAGRAM" });
    await job(p.id, { status: "SCHEDULED", scheduledFor: day(-1), platform: "FACEBOOK" });
    await job(p.id, { status: "CANCELLED", scheduledFor: day(2) });
    const a = await getDashboardActivity("A", NOW);
    expect(a.upcoming.map((j: any) => j.scheduledFor.getTime())).toEqual([day(1).getTime(), day(3).getTime()]);
  });
});

describe("calendar", () => {
  const range = calendarSchema.parse({ from: "2026-12-01", to: "2026-12-31" });
  it("returns scheduled and published jobs inside the range with the right date", async () => {
    const p = await post("bA", { approvalStatus: "APPROVED", title: "Launch" });
    await job(p.id, { status: "SCHEDULED", scheduledFor: new Date("2026-12-20T09:00:00Z") });
    await job(p.id, { status: "PUBLISHED", platform: "INSTAGRAM", completedAt: new Date("2026-12-05T10:00:00Z") });
    await job(p.id, { status: "SCHEDULED", platform: "FACEBOOK", scheduledFor: new Date("2027-02-01T09:00:00Z") });
    await job(p.id, { status: "CANCELLED", scheduledFor: new Date("2026-12-10T09:00:00Z") });
    const items = await getCalendar("A", range);
    expect(items.map((i: any) => [i.status, i.title])).toEqual([["SCHEDULED", "Launch"], ["PUBLISHED", "Launch"]]);
    expect(items[1].at).toEqual(new Date("2026-12-05T10:00:00Z"));
  });
  it("filters by platform and by owner", async () => {
    const mine = await post("bA");
    const theirs = await post("bB");
    await job(mine.id, { status: "SCHEDULED", scheduledFor: new Date("2026-12-20T09:00:00Z"), platform: "INSTAGRAM" });
    await job(mine.id, { status: "SCHEDULED", scheduledFor: new Date("2026-12-21T09:00:00Z"), platform: "FACEBOOK" });
    await job(theirs.id, { status: "SCHEDULED", scheduledFor: new Date("2026-12-22T09:00:00Z"), platform: "INSTAGRAM" });
    expect(await getCalendar("A", range)).toHaveLength(2);
    expect(await getCalendar("A", { ...range, platform: "INSTAGRAM" })).toHaveLength(1);
  });
  it("validates the range", () => {
    expect(calendarSchema.safeParse({ from: "2026-12-10", to: "2026-12-01" }).success).toBe(false);
    expect(calendarSchema.safeParse({ from: "2026-01-01", to: "2026-12-31" }).success).toBe(false);
  });
});
