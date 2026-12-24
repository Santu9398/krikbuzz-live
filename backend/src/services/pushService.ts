import webpush from "web-push";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { logger } from "../utils/logger";

let activeKeys: { publicKey: string; privateKey: string } | null = null;

function ensureVapidKeys(): { publicKey: string; privateKey: string } {
  if (activeKeys) return activeKeys;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    activeKeys = {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    };
  } else {
    activeKeys = webpush.generateVAPIDKeys();
  }
  webpush.setVapidDetails(env.VAPID_SUBJECT, activeKeys.publicKey, activeKeys.privateKey);
  return activeKeys;
}

export const pushService = {
  getPublicKey(): string {
    return ensureVapidKeys().publicKey;
  },

  async subscribe(params: {
    userId?: string;
    matchId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }): Promise<void> {
    await prisma.pushSubscription.upsert({
      where: { endpoint: params.endpoint },
      update: {
        userId: params.userId ?? null,
        matchId: params.matchId,
        p256dh: params.p256dh,
        auth: params.auth,
      },
      create: {
        userId: params.userId ?? null,
        matchId: params.matchId,
        endpoint: params.endpoint,
        p256dh: params.p256dh,
        auth: params.auth,
      },
    });
  },

  async unsubscribe(endpoint: string): Promise<void> {
    await prisma.pushSubscription.deleteMany({
      where: { endpoint },
    });
  },

  async notifyWicket(params: {
    matchId: string;
    batterName: string;
    bowlerName: string;
    wicketType: string | null;
    scoreText: string;
  }): Promise<void> {
    const subs = await prisma.pushSubscription.findMany({
      where: { matchId: params.matchId },
    });
    if (subs.length === 0) return;

    ensureVapidKeys();
    const payload = JSON.stringify({
      title: `WICKET! ${params.batterName} out`,
      body: `${params.bowlerName} strikes (${params.wicketType ?? "Wicket"}) — Score ${params.scoreText}`,
      url: `/matches/${params.matchId}`,
    });

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload
          );
        } catch (err: unknown) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
          } else {
            logger.warn("Web push send failed", {
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
      })
    );
  },
};
