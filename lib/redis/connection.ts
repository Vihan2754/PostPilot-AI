import IORedis from "ioredis";

type Role = "producer" | "worker";
const cache = new Map<Role, IORedis>();

/**
 * producer: used by the web app. Fails fast when Redis is down so API requests return an error instead of hanging.
 * worker:   BullMQ requires maxRetriesPerRequest = null so blocking commands can wait.
 */
export function getRedis(role: Role = "producer"): IORedis {
  const hit = cache.get(role);
  if (hit) return hit;
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not configured");
  const conn = role === "worker"
    ? new IORedis(url, { maxRetriesPerRequest: null })
    : new IORedis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 1, lazyConnect: false });
  conn.on("error", (e) => console.error(`[redis:${role}]`, e.message));
  cache.set(role, conn);
  return conn;
}
