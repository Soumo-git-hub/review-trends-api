import "dotenv/config";
import { createServer } from "node:http";
import { createApp } from "./app";
import { prisma } from "./db";
import { closeAccessLogQueue } from "./queue";

const port = Number(process.env.PORT ?? 3000);
const server = createServer(createApp());
let shuttingDown = false;

server.listen(port, () => {
  console.log(`HTTP server listening on port ${port}`);
});

async function shutdown() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  server.close(async () => {
    await closeAccessLogQueue();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.once("SIGINT", () => { void shutdown(); });
process.once("SIGTERM", () => { void shutdown(); });
