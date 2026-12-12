import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.upsert({
    where: { email: "demo@postpilot.dev" }, update: {},
    create: { email: "demo@postpilot.dev", name: "Demo User", passwordHash: await bcrypt.hash("Demo1234!", 12) },
  });
  if (await prisma.business.findFirst({ where: { userId: user.id } })) return console.log("Seed already applied");
  await prisma.business.create({
    data: {
      userId: user.id, name: "Brew & Bloom", industry: "Coffee roaster",
      description: "A neighbourhood coffee shop and roastery serving single-origin espresso and pastries.",
      targetAudience: "Local professionals and students", brandVoice: "Warm, welcoming, a little playful. Short sentences.",
      language: "English", productsServices: ["Espresso", "Cold brew", "Fresh pastries", "Whole bean coffee"],
      keyFacts: ["Open daily 7am to 6pm", "Beans are roasted in-house", "Students get 15% off with a valid ID"],
      prohibitedPhrases: ["cheapest in town", "best coffee in the world"],
      socialAccounts: { create: [{ platform: "FACEBOOK", displayName: "Brew & Bloom (Demo)" }, { platform: "INSTAGRAM", displayName: "Brew & Bloom (Demo)" }] },
    },
  });
  console.log("Seeded demo@postpilot.dev / Demo1234!");
}
main().finally(() => prisma.$disconnect());
