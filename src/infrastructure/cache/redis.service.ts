import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private readonly keyPrefix: string;
  private readonly defaultTtl: number;

  constructor(private readonly configService: ConfigService) {
    this.keyPrefix = this.configService.get<string>('redis.keyPrefix', 'saas:');
    this.defaultTtl = this.configService.get<number>('redis.ttl', 3600);

    this.client = new Redis({
      host: this.configService.get<string>('redis.host', 'localhost'),
      port: this.configService.get<number>('redis.port', 6379),
      password: this.configService.get<string>('redis.password'),
      db: this.configService.get<number>('redis.db', 0),
      keyPrefix: this.keyPrefix,
      retryStrategy: (times: number) => {
        if (times > 3) {
          this.logger.error(
            `Redis connection failed after ${times} attempts, giving up`,
          );
          return null;
        }
        const delay = Math.min(times * 200, 2000);
        this.logger.warn(
          `Redis connection attempt ${times}, retrying in ${delay}ms`,
        );
        return delay;
      },
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    });

    this.client.on('connect', () => {
      this.logger.log('Redis connection established');
    });

    this.client.on('error', (error: Error) => {
      this.logger.error('Redis connection error', error.message);
    });

    this.client.on('close', () => {
      this.logger.warn('Redis connection closed');
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
    this.logger.log('Redis connection closed gracefully');
  }

  /**
   * Returns the underlying ioredis client for advanced operations.
   */
  getClient(): Redis {
    return this.client;
  }

  /**
   * Get a value by key, automatically deserializing JSON.
   */
  async get<T = unknown>(key: string): Promise<T | null> {
    const value = await this.client.get(key);
    if (value === null) {
      return null;
    }

    try {
      return JSON.parse(value) as T;
    } catch {
      return value as unknown as T;
    }
  }

  /**
   * Set a value by key with an optional TTL (in seconds).
   * Values are serialized to JSON.
   */
  async set<T = unknown>(
    key: string,
    value: T,
    ttlSeconds?: number,
  ): Promise<void> {
    const serialized =
      typeof value === 'string' ? value : JSON.stringify(value);
    const ttl = ttlSeconds ?? this.defaultTtl;

    if (ttl > 0) {
      await this.client.setex(key, ttl, serialized);
    } else {
      await this.client.set(key, serialized);
    }
  }

  /**
   * Delete one or more keys.
   */
  async del(...keys: string[]): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }
    return this.client.del(...keys);
  }

  /**
   * Check if a key exists.
   */
  async exists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);
    return result === 1;
  }

  /**
   * Set the TTL of an existing key.
   */
  async expire(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.expire(key, ttlSeconds);
    return result === 1;
  }

  /**
   * Increment a numeric value stored at key.
   */
  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  /**
   * Decrement a numeric value stored at key.
   */
  async decr(key: string): Promise<number> {
    return this.client.decr(key);
  }

  /**
   * Invalidate all keys matching a glob pattern.
   * Uses SCAN to avoid blocking the Redis server.
   */
  async invalidatePattern(pattern: string): Promise<number> {
    let deletedCount = 0;
    let cursor = '0';

    // The key prefix is automatically applied by ioredis, so we need
    // to account for it when scanning. SCAN sees the full key including prefix.
    const fullPattern = `${this.keyPrefix}${pattern}`;

    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        fullPattern,
        'COUNT',
        100,
      );
      cursor = nextCursor;

      if (keys.length > 0) {
        // Keys returned by SCAN include the prefix, but ioredis adds prefix
        // to DEL commands automatically. We strip the prefix before deleting.
        const strippedKeys = keys.map((key) =>
          key.startsWith(this.keyPrefix)
            ? key.slice(this.keyPrefix.length)
            : key,
        );
        const deleted = await this.client.del(...strippedKeys);
        deletedCount += deleted;
      }
    } while (cursor !== '0');

    this.logger.debug(
      `Invalidated ${deletedCount} keys matching pattern: ${pattern}`,
    );
    return deletedCount;
  }

  /**
   * Get or set a cached value. If the key does not exist, the factory
   * function is called and the result is cached.
   */
  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    ttlSeconds?: number,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const value = await factory();
    await this.set(key, value, ttlSeconds);
    return value;
  }

  /**
   * Hash operations: set a field in a hash.
   */
  async hset(key: string, field: string, value: unknown): Promise<void> {
    const serialized =
      typeof value === 'string' ? value : JSON.stringify(value);
    await this.client.hset(key, field, serialized);
  }

  /**
   * Hash operations: get a field from a hash.
   */
  async hget<T = unknown>(key: string, field: string): Promise<T | null> {
    const value = await this.client.hget(key, field);
    if (value === null) {
      return null;
    }

    try {
      return JSON.parse(value) as T;
    } catch {
      return value as unknown as T;
    }
  }

  /**
   * Hash operations: delete a field from a hash.
   */
  async hdel(key: string, ...fields: string[]): Promise<number> {
    return this.client.hdel(key, ...fields);
  }

  /**
   * Hash operations: get all fields and values from a hash.
   */
  async hgetall<T = Record<string, unknown>>(key: string): Promise<T | null> {
    const result = await this.client.hgetall(key);
    if (!result || Object.keys(result).length === 0) {
      return null;
    }

    const parsed: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(result)) {
      try {
        parsed[field] = JSON.parse(value);
      } catch {
        parsed[field] = value;
      }
    }

    return parsed as T;
  }
}
