import { Queue } from "bullmq";
import { HttpError } from "./errors";

export const ACCESS_LOG_QUEUE = "access-logs";

export type AccessLogJob = {
  text: string;
};

export function redisConnectionOptions(worker = false) {
  const redisUrl = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
  const options = {
    host: redisUrl.hostname,
    port: Number(redisUrl.port || 6379),
    maxRetriesPerRequest: worker ? null : 1,
    connectTimeout: 5_000,
    enableOfflineQueue: worker,
    ...(redisUrl.username ? { username: decodeURIComponent(redisUrl.username) } : {}),
    ...(redisUrl.password ? { password: decodeURIComponent(redisUrl.password) } : {}),
    ...(redisUrl.pathname.length > 1 ? { db: Number(redisUrl.pathname.slice(1)) } : {}),
    ...(redisUrl.protocol === "rediss:" ? { tls: {} } : {}),
  };
  return options;
}

export const accessLogQueue = new Queue<AccessLogJob>(ACCESS_LOG_QUEUE, {
  connection: redisConnectionOptions(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 500 },
    removeOnComplete: { age: 3_600, count: 1_000 },
    removeOnFail: { age: 86_400, count: 1_000 },
  },
});

accessLogQueue.on("error", (error) => {
  console.error(`Access-log queue error: ${error.message}`);
});

export async function enqueueAccessLog(text: string) {
  try {
    await accessLogQueue.add("access-log", { text });
  } catch {
    throw new HttpError(503, "access logging service is unavailable");
  }
}

export async function closeAccessLogQueue() {
  await accessLogQueue.close();
}
