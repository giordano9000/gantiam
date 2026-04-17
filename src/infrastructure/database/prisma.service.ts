import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private currentTenantId: string | null = null;

  constructor(private readonly configService: ConfigService) {
    const logQueries = configService.get<boolean>('database.logQueries', false);

    super({
      datasources: {
        db: {
          url: configService.get<string>('database.url'),
        },
      },
      log: logQueries
        ? [
            { emit: 'event', level: 'query' },
            { emit: 'stdout', level: 'info' },
            { emit: 'stdout', level: 'warn' },
            { emit: 'stdout', level: 'error' },
          ]
        : [
            { emit: 'stdout', level: 'warn' },
            { emit: 'stdout', level: 'error' },
          ],
    });
  }

  async onModuleInit(): Promise<void> {
    this.applySoftDeleteMiddleware();
    this.applyTenantScopingMiddleware();

    try {
      await this.$connect();
      this.logger.log('Database connection established');
    } catch (error) {
      this.logger.error('Failed to connect to database', error);
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  setTenantId(tenantId: string | null): void {
    this.currentTenantId = tenantId;
  }

  getTenantId(): string | null {
    return this.currentTenantId;
  }

  private applySoftDeleteMiddleware(): void {
    this.$use(async (params: Prisma.MiddlewareParams, next) => {
      const modelsWithSoftDelete = this.getModelsWithSoftDelete();

      if (!params.model || !modelsWithSoftDelete.includes(params.model)) {
        return next(params);
      }

      // Intercept delete operations and convert to soft delete
      if (params.action === 'delete') {
        params.action = 'update';
        params.args['data'] = { deletedAt: new Date() };
        return next(params);
      }

      if (params.action === 'deleteMany') {
        params.action = 'updateMany';
        if (params.args.data !== undefined) {
          params.args.data['deletedAt'] = new Date();
        } else {
          params.args['data'] = { deletedAt: new Date() };
        }
        return next(params);
      }

      // Filter out soft-deleted records on read operations
      if (params.action === 'findUnique' || params.action === 'findFirst') {
        params.action = 'findFirst';
        if (!params.args) params.args = {};
        if (params.args.where) {
          params.args.where['deletedAt'] = null;
        } else {
          params.args['where'] = { deletedAt: null };
        }
        return next(params);
      }

      if (params.action === 'findMany' || params.action === 'count') {
        if (!params.args) params.args = {};
        if (params.args.where) {
          if (params.args.where['deletedAt'] === undefined) {
            params.args.where['deletedAt'] = null;
          }
        } else {
          params.args['where'] = { deletedAt: null };
        }
        return next(params);
      }

      return next(params);
    });
  }

  private applyTenantScopingMiddleware(): void {
    this.$use(async (params: Prisma.MiddlewareParams, next) => {
      const tenantScopedModels = this.getTenantScopedModels();

      if (!params.model || !tenantScopedModels.includes(params.model)) {
        return next(params);
      }

      if (!this.currentTenantId) {
        return next(params);
      }

      const tenantId = this.currentTenantId;

      // Inject tenantId on create operations
      if (params.action === 'create') {
        if (params.args.data) {
          params.args.data['tenantId'] = tenantId;
        }
        return next(params);
      }

      if (params.action === 'createMany') {
        if (Array.isArray(params.args.data)) {
          params.args.data = params.args.data.map(
            (item: Record<string, unknown>) => ({
              ...item,
              tenantId,
            }),
          );
        }
        return next(params);
      }

      // Scope read, update, and delete operations by tenantId
      const actionsToScope = [
        'findUnique',
        'findFirst',
        'findMany',
        'count',
        'aggregate',
        'groupBy',
        'update',
        'updateMany',
        'delete',
        'deleteMany',
      ];

      if (actionsToScope.includes(params.action)) {
        if (!params.args) {
          params.args = {};
        }
        if (params.args.where) {
          params.args.where['tenantId'] = tenantId;
        } else {
          params.args['where'] = { tenantId };
        }
        return next(params);
      }

      return next(params);
    });
  }

  /**
   * Returns the list of model names that support soft delete.
   * Override or extend this method as new models are added.
   */
  private getModelsWithSoftDelete(): string[] {
    return ['User', 'Tenant', 'Project', 'Task'];
  }

  /**
   * Returns the list of model names that are scoped by tenant.
   * Override or extend this method as new models are added.
   */
  private getTenantScopedModels(): string[] {
    // Only models that have a direct `tenantId` column.
    // Models scoped indirectly through a parent (e.g. Milestone via Project,
    // ResourceAvailability via Resource, InvoiceItem via Invoice,
    // TaskAssignment/TaskDependency via Task, TeamMember/ProjectTeam via Team,
    // WorkflowStatus/WorkflowTransition via Workflow, ClientContact via Client)
    // should NOT be listed here.
    return [
      'Project',
      'Task',
      'Timesheet',
      'Team',
      'Client',
      'Resource',
      'Invoice',
      'Notification',
      'AuditLog',
      'File',
      'Comment',
      'Tag',
      'Workflow',
      'Webhook',
    ];
  }

  /**
   * Execute a callback within a transaction.
   */
  async executeInTransaction<T>(
    fn: (prisma: Prisma.TransactionClient) => Promise<T>,
    options?: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T> {
    return this.$transaction(fn, {
      maxWait: options?.maxWait ?? 5000,
      timeout: options?.timeout ?? 10000,
      isolationLevel: options?.isolationLevel,
    });
  }

  /**
   * Health check for the database connection.
   */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
