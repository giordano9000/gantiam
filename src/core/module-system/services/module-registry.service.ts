import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { ModuleDefinition } from '../interfaces/module-definition.interface';

@Injectable()
export class ModuleRegistryService implements OnModuleInit {
  private readonly logger = new Logger(ModuleRegistryService.name);
  private readonly modules = new Map<string, ModuleDefinition>();
  private redis: Redis;

  private static readonly CACHE_PREFIX = 'module_enabled:';
  private static readonly CACHE_TTL = 300; // 5 minutes

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const redisHost = this.configService.get<string>('redis.host', 'localhost');
    const redisPort = this.configService.get<number>('redis.port', 6379);
    const redisPassword = this.configService.get<string>('redis.password');
    const redisDb = this.configService.get<number>('redis.db', 0);

    this.redis = new Redis({
      host: redisHost,
      port: redisPort,
      password: redisPassword || undefined,
      db: redisDb,
      lazyConnect: true,
    });

    try {
      await this.redis.connect();
      this.logger.log('Module registry Redis connection established');
    } catch (error) {
      this.logger.warn(
        'Module registry Redis connection failed; falling back to DB-only lookups',
        (error as Error).message,
      );
    }
  }

  /**
   * Register a module definition in the in-memory registry.
   */
  register(definition: ModuleDefinition): void {
    if (this.modules.has(definition.slug)) {
      this.logger.warn(
        `Module "${definition.slug}" is already registered; overwriting`,
      );
    }

    this.modules.set(definition.slug, definition);
    this.logger.log(
      `Module registered: ${definition.name} (${definition.slug}) v${definition.version}`,
    );
  }

  /**
   * Retrieve a module definition by slug.
   */
  getModule(slug: string): ModuleDefinition | undefined {
    return this.modules.get(slug);
  }

  /**
   * Retrieve all registered module definitions.
   */
  getAllModules(): ModuleDefinition[] {
    return Array.from(this.modules.values());
  }

  /**
   * Check if a module is enabled for a given tenant.
   * Checks Redis cache first, then falls back to the database.
   */
  async isModuleEnabled(tenantId: string, slug: string): Promise<boolean> {
    const definition = this.modules.get(slug);

    // Core modules are always considered enabled
    if (definition?.isCore) {
      return true;
    }

    // Check Redis cache
    const cacheKey = `${ModuleRegistryService.CACHE_PREFIX}${tenantId}:${slug}`;

    try {
      const cached = await this.redis.get(cacheKey);
      if (cached !== null) {
        return cached === '1';
      }
    } catch {
      // Redis unavailable; proceed to DB lookup
    }

    // Query the database
    const tenantModule = await this.prisma.tenantModule.findFirst({
      where: {
        tenantId,
        module: {
          slug,
        },
        enabled: true,
      },
    });

    const isEnabled = !!tenantModule;

    // Cache the result
    try {
      await this.redis.set(
        cacheKey,
        isEnabled ? '1' : '0',
        'EX',
        ModuleRegistryService.CACHE_TTL,
      );
    } catch {
      // Redis unavailable; silently continue
    }

    return isEnabled;
  }

  /**
   * Invalidate the cached module-enabled status for a tenant/module pair.
   * Call this when a module is enabled or disabled for a tenant.
   */
  async invalidateCache(tenantId: string, slug: string): Promise<void> {
    const cacheKey = `${ModuleRegistryService.CACHE_PREFIX}${tenantId}:${slug}`;

    try {
      await this.redis.del(cacheKey);
    } catch {
      // Redis unavailable; silently continue
    }
  }
}
