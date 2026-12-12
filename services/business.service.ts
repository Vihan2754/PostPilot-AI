import { prisma } from "@/lib/db/prisma";
import { notFound } from "@/lib/utils/api";
import type { z } from "zod";
import type { businessSchema, businessUpdateSchema } from "@/lib/validation/schemas";

/** Ownership check used by every service that touches business-scoped data. */
export async function getOwnedBusiness(userId: string, businessId: string) {
  const b = await prisma.business.findFirst({ where: { id: businessId, userId } });
  if (!b) throw notFound("Business"); // 404 (not 403) so IDs of other users' data are not revealed
  return b;
}
export const listBusinesses = (userId: string) => prisma.business.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });

export async function createBusiness(userId: string, input: z.infer<typeof businessSchema>) {
  // Nested create runs in a single transaction. Demo accounts for both platforms are clearly marked as mock.
  return prisma.business.create({
    data: {
      ...input, userId,
      socialAccounts: { create: (["FACEBOOK", "INSTAGRAM"] as const).map((platform) => ({ platform, displayName: `${input.name} (Demo)`, isMock: true })) },
    },
  });
}
export async function updateBusiness(userId: string, id: string, input: z.infer<typeof businessUpdateSchema>) {
  await getOwnedBusiness(userId, id);
  return prisma.business.update({ where: { id }, data: input });
}
