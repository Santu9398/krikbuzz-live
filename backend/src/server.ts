import http from "node:http";
import bcrypt from "bcryptjs";
import { createApp } from "./app";
import { env } from "./config/env";
import { disconnectPrisma, prisma } from "./config/prisma";
import { redisCoordinator } from "./config/redis";
import { matchSimulator } from "./simulator/matchSimulator";
import { logger } from "./utils/logger";
import { wsHub } from "./websocket/wsHub";

async function ensureSeedUsers(): Promise<void> {
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const email = env.ADMIN_EMAIL.toLowerCase();
    const existingAdmin = await prisma.user.findUnique({ where: { email } });
    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 10);
      await prisma.user.create({
        data: {
          email,
          name: env.ADMIN_NAME,
          passwordHash,
          role: "admin",
        },
      });
      logger.info("Provisioned protected admin account from environment");
    }
  }

  const demoFanEmail = env.DEMO_FAN_EMAIL.toLowerCase();
  const existingFan = await prisma.user.findUnique({ where: { email: demoFanEmail } });
  if (!existingFan) {
    const passwordHash = await bcrypt.hash(env.DEMO_FAN_PASSWORD, 10);
    await prisma.user.create({
      data: {
        email: demoFanEmail,
        name: env.DEMO_FAN_NAME,
        passwordHash,
        role: "fan",
        totalPoints: 30,
      },
    });
    logger.info("Provisioned demo fan account");
  }
}

async function bootstrap(): Promise<void> {
  await redisCoordinator.init();

  const app = createApp();
  const server = http.createServer(app);
  wsHub.attach(server);

  await matchSimulator.ensureInitialized();
  await ensureSeedUsers();
  matchSimulator.start();

  server.listen(env.PORT, "0.0.0.0", () => {
    logger.info(`Krikbuzz Live server listening on http://0.0.0.0:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    logger.info("Graceful shutdown initiated", { signal });
    matchSimulator.stop();
    await wsHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await redisCoordinator.close();
    await disconnectPrisma();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  logger.error("Fatal server startup failure", {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
