import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getRedis } from "@/lib/redis/connection";

export const dynamic = "force-dynamic";
/** For deployment checks. Reports only ok/fail per dependency, never connection details. */
export async function GET() {
  const check = async (fn: () => Promise<unknown>) => { try { await fn(); return "ok"; } catch { return "down"; } };
  const [database, redis] = await Promise.all([check(() => prisma.$queryRaw`SELECT 1`), check(() => getRedis("producer").ping())]);
  return NextResponse.json({ database, redis }, { status: database === "ok" && redis === "ok" ? 200 : 503 });
}
