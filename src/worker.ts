import "dotenv/config";
import { Worker } from "bullmq";
import { prisma } from "./db";
import { ACCESS_LOG_QUEUE, type AccessLogJob, redisConnectionOptions } from "./queue";

const worker = new Worker<AccessLogJob>(
  ACCESS_LOG_QUEUE,
  async (job) => {
    await prisma.accessLog.create({ data: { text: job.data.text } });
  },
  {
    connection: redisConnectionOptions(true),
    concurrency: 2,
  },
);

worker.on("failed", (job, error) => {
  console.error(`Access-log job ${job?.id ?? "unknown"} failed: ${error.message}`);
});
worker.on("error", (error) => {
  console.error(`Access-log worker error: ${error.message}`);
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  await worker.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.once("SIGINT", () => { void shutdown(); });
process.once("SIGTERM", () => { void shutdown(); });

console.log(`BullMQ worker listening on ${ACCESS_LOG_QUEUE}`);
