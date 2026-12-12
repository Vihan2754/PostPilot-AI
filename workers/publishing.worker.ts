import { Worker, UnrecoverableError } from "bullmq";
import { PrismaClient } from "@prisma/client";
import { getRedis } from "@/lib/redis/connection";
import { getPublishingProvider } from "@/providers/publishing";
import { PUBLISHING_QUEUE, MAX_ATTEMPTS, type QueueJobData } from "./queues/publishing.queue";
import { NonRetryableError, processPublishingJob } from "./process-publishing-job";

const prisma = new PrismaClient();
const provider = getPublishingProvider();

const worker = new Worker<QueueJobData>(
  PUBLISHING_QUEUE,
  async (job) => {
    try {
      const outcome = await processPublishingJob(prisma, provider, job.data.jobId, { isFinalAttempt: job.attemptsMade + 1 >= (job.opts.attempts ?? MAX_ATTEMPTS) });
      console.log(`[worker] ${job.id} -> ${outcome}`);
      return outcome;
    } catch (e) {
      if (e instanceof NonRetryableError) throw new UnrecoverableError(e.message); // skip BullMQ retries
      throw e;
    }
  },
  { connection: getRedis("worker"), concurrency: 5 },
);

worker.on("ready", () => console.log(`[worker] listening on "${PUBLISHING_QUEUE}" using ${provider.name} provider (simulated: ${provider.isSimulated})`));
worker.on("failed", (job, err) => console.warn(`[worker] ${job?.id} failed (attempt ${job?.attemptsMade}): ${err.message}`));
worker.on("error", (err) => console.error("[worker] error", err.message));

async function shutdown(signal: string) {
  console.log(`[worker] ${signal} received, finishing active jobs...`);
  await worker.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
