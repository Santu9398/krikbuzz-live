import bcrypt from "bcryptjs";
import { env } from "../src/config/env";
import { disconnectPrisma, prisma } from "../src/config/prisma";
import { matchSimulator } from "../src/simulator/matchSimulator";

async function seed(): Promise<void> {
  await matchSimulator.ensureInitialized();

  // Seed demo fan & secondary fans for realistic initial leaderboard
  const demoFans = [
    {
      email: env.DEMO_FAN_EMAIL.toLowerCase(),
      name: env.DEMO_FAN_NAME,
      password: env.DEMO_FAN_PASSWORD,
      totalPoints: 30,
    },
    {
      email: "kavya.fan@krikbuzz.live",
      name: "Kavya Nair",
      password: "DemoFanPassword123!",
      totalPoints: 23,
    },
    {
      email: "rohit.fan@krikbuzz.live",
      name: "Vikram Patel",
      password: "DemoFanPassword123!",
      totalPoints: 16,
    },
  ];

  for (const fan of demoFans) {
    const passwordHash = await bcrypt.hash(fan.password, 10);
    await prisma.user.upsert({
      where: { email: fan.email },
      update: {},
      create: {
        email: fan.email,
        name: fan.name,
        passwordHash,
        role: "fan",
        totalPoints: fan.totalPoints,
      },
    });
  }

  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 10);
    await prisma.user.upsert({
      where: { email: env.ADMIN_EMAIL.toLowerCase() },
      update: { role: "admin" },
      create: {
        email: env.ADMIN_EMAIL.toLowerCase(),
        name: env.ADMIN_NAME,
        passwordHash,
        role: "admin",
      },
    });
  }

  // Advance 6 initial deliveries if the match has 0 balls so demo scoreboard is immediately rich
  const match = await prisma.match.findUnique({ where: { id: "demo" } });
  if (match && match.currentSeq === 0) {
    for (let i = 0; i < 6; i++) {
      await matchSimulator.stepMatch("demo", false);
    }
  }

  console.log("Database seed completed for Krikbuzz Live.");
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await disconnectPrisma();
  });
