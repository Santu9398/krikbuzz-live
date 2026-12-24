import crypto from "node:crypto";
import Redis from "ioredis";
import { env } from "./env";
import { logger } from "../utils/logger";

export const INSTANCE_ID = crypto.randomUUID();

type MessageHandler = (channel: string, payload: string) => void;

class RedisCoordinator {
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private connected = false;
  private handlers: MessageHandler[] = [];
  private memoryRateLimits = new Map<string, number[]>();

  async init(): Promise<void> {
    if (!env.REDIS_URL) {
      logger.info("REDIS_URL not configured; running in single-instance mode");
      return;
    }

    try {
      this.pub = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
      });
      this.sub = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
      });

      this.pub.on("error", (err) => {
        logger.warn("Redis pub error; falling back gracefully", { error: err.message });
        this.connected = false;
      });
      this.sub.on("error", (err) => {
        logger.warn("Redis sub error; falling back gracefully", { error: err.message });
        this.connected = false;
      });
      this.pub.on("ready", () => {
        this.connected = true;
      });

      await this.pub.connect();
      await this.sub.connect();
      await this.sub.subscribe("krikbuzz:events");
      this.sub.on("message", (channel, message) => {
        for (const handler of this.handlers) {
          handler(channel, message);
        }
      });
      this.connected = true;
      logger.info("Redis Pub/Sub connected", { instanceId: INSTANCE_ID });
    } catch (err) {
      logger.warn("Redis unavailable; continuing in single-instance mode", {
        error: err instanceof Error ? err.message : String(err),
      });
      this.connected = false;
    }
  }

  isReady(): boolean {
    return this.connected && this.pub?.status === "ready";
  }

  onMessage(handler: MessageHandler): void {
    this.handlers.push(handler);
  }

  async publish(event: Record<string, unknown>): Promise<boolean> {
    if (!this.isReady() || !this.pub) return false;
    try {
      await this.pub.publish(
        "krikbuzz:events",
        JSON.stringify({ originInstanceId: INSTANCE_ID, ...event })
      );
      return true;
    } catch (err) {
      logger.warn("Redis publish failed; local broadcast still active", {
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    if (!this.isReady() || !this.pub) return true;
    try {
      const result = await this.pub.set(key, INSTANCE_ID, "PX", ttlMs, "NX");
      return result === "OK";
    } catch {
      return true;
    }
  }

  async renewLock(key: string, ttlMs: number): Promise<boolean> {
    if (!this.isReady() || !this.pub) return true;
    try {
      const script =
        'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) else return 0 end';
      const res = await this.pub.eval(script, 1, key, INSTANCE_ID, String(ttlMs));
      return Number(res) === 1;
    } catch {
      return true;
    }
  }

  async releaseLock(key: string): Promise<void> {
    if (!this.isReady() || !this.pub) return;
    try {
      const script =
        'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';
      await this.pub.eval(script, 1, key, INSTANCE_ID);
    } catch {
      // ignore on shutdown
    }
  }

  async checkSlidingWindow(
    key: string,
    maxEvents: number,
    windowMs: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    const now = Date.now();
    const cutoff = now - windowMs;

    if (this.isReady() && this.pub) {
      try {
        const redisKey = `rl:${key}`;
        const member = `${now}-${crypto.randomUUID()}`;
        const multi = this.pub.multi();
        multi.zremrangebyscore(redisKey, 0, cutoff);
        multi.zcard(redisKey);
        const preResults = await multi.exec();
        const count = Number(preResults?.[1]?.[1] ?? 0);
        if (count >= maxEvents) {
          return {
            allowed: false,
            remaining: 0,
            retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)),
          };
        }
        await this.pub
          .multi()
          .zadd(redisKey, now, member)
          .pexpire(redisKey, windowMs)
          .exec();
        return {
          allowed: true,
          remaining: Math.max(0, maxEvents - (count + 1)),
          retryAfterSeconds: 0,
        };
      } catch {
        // fall back to memory sliding window
      }
    }

    const timestamps = (this.memoryRateLimits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (timestamps.length >= maxEvents) {
      const oldest = timestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.memoryRateLimits.set(key, timestamps);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    timestamps.push(now);
    this.memoryRateLimits.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, maxEvents - timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  resetMemoryRateLimits(): void {
    this.memoryRateLimits.clear();
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.pub?.quit(), this.sub?.quit()]);
    this.connected = false;
  }
}

export const redisCoordinator = new RedisCoordinator();
