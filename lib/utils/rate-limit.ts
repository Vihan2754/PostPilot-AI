/** Fixed-window limiter. In-memory per instance; swap for Redis (INCR + EXPIRE) when running multiple web instances. */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit = 10, windowMs = 60_000, now = Date.now()) {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) { buckets.set(key, { count: 1, resetAt: now + windowMs }); return { ok: true, retryAfterSec: 0 }; }
  if (b.count >= limit) return { ok: false, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  b.count++;
  return { ok: true, retryAfterSec: 0 };
}
export const _resetRateLimits = () => buckets.clear();

/** Redis-backed limiter shared by every web instance. Falls back to the in-memory limiter if Redis is unreachable. */
export async function rateLimitShared(key: string, limit = 10, windowMs = 60_000) {
  try {
    const { getRedis } = await import("@/lib/redis/connection");
    const redis = getRedis("producer");
    const k = `rl:${key}`;
    const n = await redis.incr(k);
    if (n === 1) await redis.pexpire(k, windowMs);
    if (n <= limit) return { ok: true, retryAfterSec: 0 };
    const ttl = await redis.pttl(k);
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil(ttl / 1000)) };
  } catch {
    return rateLimit(key, limit, windowMs);
  }
}
