import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { AppConfig } from '../../config/app-config';

/** Cache, verrous distribués, compteurs de limitation, positions temps réel. */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly client: Redis;

  constructor(cfg: AppConfig) {
    this.client = new Redis(cfg.redisUrl, { maxRetriesPerRequest: 3, lazyConnect: false });
    this.client.on('error', (e) => this.logger.error(`Redis: ${e.message}`));
  }

  async onModuleDestroy() {
    await this.client.quit().catch(() => undefined);
  }

  /** Verrou distribué (SET NX PX) avec libération sûre (compare-and-delete). */
  async withLock<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T | null> {
    const token = randomUUID();
    const ok = await this.client.set(`lock:${key}`, token, 'PX', ttlMs, 'NX');
    if (!ok) return null;
    try {
      return await fn();
    } finally {
      await this.client.eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
        1,
        `lock:${key}`,
        token,
      );
    }
  }

  /** Compteur à fenêtre fixe ; retourne le nombre d'appels dans la fenêtre. */
  async hit(key: string, windowSec: number): Promise<number> {
    const n = await this.client.incr(key);
    if (n === 1) await this.client.expire(key, windowSec);
    return n;
  }

  async getJson<T>(key: string): Promise<T | null> {
    const v = await this.client.get(key);
    return v ? (JSON.parse(v) as T) : null;
  }

  async setJson(key: string, value: unknown, ttlSec?: number) {
    const s = JSON.stringify(value);
    if (ttlSec) await this.client.set(key, s, 'EX', ttlSec);
    else await this.client.set(key, s);
  }
}
