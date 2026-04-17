import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { CreateTenantDto, UpdateTenantDto } from '../dto';

@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  private static readonly DEFAULT_ROLES = [
    { name: 'admin', description: 'Tenant administrator with full access', isSystem: true },
    { name: 'manager', description: 'Project and team manager', isSystem: true },
    { name: 'member', description: 'Regular team member', isSystem: true },
    { name: 'viewer', description: 'Read-only access', isSystem: true },
  ];

  private static readonly DEFAULT_MODULE_SLUGS = [
    'projects',
    'tasks',
    'timesheets',
  ];

  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateTenantDto) {
    const existing = await this.prisma.tenant.findUnique({
      where: { slug: dto.slug },
    });

    if (existing) {
      throw new ConflictException(`A tenant with slug "${dto.slug}" already exists`);
    }

    const tenant = await this.prisma.$transaction(async (tx) => {
      const newTenant = await tx.tenant.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          plan: dto.plan || 'FREE',
          timezone: dto.timezone || 'UTC',
          locale: dto.locale || 'en',
          status: 'ACTIVE',
          settings: {},
          metadata: {},
        },
      });

      // Seed default roles
      await tx.role.createMany({
        data: TenantService.DEFAULT_ROLES.map((role) => ({
          tenantId: newTenant.id,
          ...role,
        })),
      });

      // Enable default modules
      const coreModules = await tx.module.findMany({
        where: {
          slug: { in: TenantService.DEFAULT_MODULE_SLUGS },
        },
      });

      if (coreModules.length > 0) {
        await tx.tenantModule.createMany({
          data: coreModules.map((mod) => ({
            tenantId: newTenant.id,
            moduleId: mod.id,
            enabled: true,
            config: {},
          })),
        });
      }

      return newTenant;
    });

    this.logger.log(`Tenant created: ${tenant.slug} (${tenant.id})`);
    return tenant;
  }

  async findById(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        enabledModules: {
          include: {
            module: {
              select: { id: true, slug: true, name: true },
            },
          },
        },
        _count: {
          select: { users: true, projects: true },
        },
      },
    });

    if (!tenant || tenant.deletedAt) {
      throw new NotFoundException('Tenant not found');
    }

    return tenant;
  }

  async findBySlug(slug: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug },
    });

    if (!tenant || tenant.deletedAt) {
      throw new NotFoundException('Tenant not found');
    }

    return tenant;
  }

  async update(tenantId: string, dto: UpdateTenantDto) {
    const tenant = await this.findById(tenantId);

    if (dto.slug && dto.slug !== tenant.slug) {
      const existing = await this.prisma.tenant.findUnique({
        where: { slug: dto.slug },
      });
      if (existing) {
        throw new ConflictException(`A tenant with slug "${dto.slug}" already exists`);
      }
    }

    const updated = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.plan !== undefined && { plan: dto.plan }),
        ...(dto.timezone !== undefined && { timezone: dto.timezone }),
        ...(dto.locale !== undefined && { locale: dto.locale }),
      },
    });

    this.logger.log(`Tenant updated: ${updated.slug} (${updated.id})`);
    return updated;
  }

  async softDelete(tenantId: string) {
    await this.findById(tenantId);

    const deleted = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        deletedAt: new Date(),
        status: 'CANCELLED',
      },
    });

    this.logger.log(`Tenant soft-deleted: ${deleted.slug} (${deleted.id})`);
    return { message: 'Tenant deleted successfully' };
  }

  async enableModule(tenantId: string, moduleSlug: string) {
    await this.findById(tenantId);

    const moduleRecord = await this.prisma.module.findUnique({
      where: { slug: moduleSlug },
    });

    if (!moduleRecord) {
      throw new NotFoundException(`Module "${moduleSlug}" not found`);
    }

    const existing = await this.prisma.tenantModule.findUnique({
      where: {
        tenantId_moduleId: {
          tenantId,
          moduleId: moduleRecord.id,
        },
      },
    });

    if (existing) {
      if (existing.enabled) {
        return existing;
      }

      return this.prisma.tenantModule.update({
        where: { id: existing.id },
        data: {
          enabled: true,
          disabledAt: null,
        },
      });
    }

    return this.prisma.tenantModule.create({
      data: {
        tenantId,
        moduleId: moduleRecord.id,
        enabled: true,
        config: {},
      },
    });
  }

  async disableModule(tenantId: string, moduleSlug: string) {
    await this.findById(tenantId);

    const moduleRecord = await this.prisma.module.findUnique({
      where: { slug: moduleSlug },
    });

    if (!moduleRecord) {
      throw new NotFoundException(`Module "${moduleSlug}" not found`);
    }

    if (moduleRecord.isCore) {
      throw new ConflictException('Core modules cannot be disabled');
    }

    const existing = await this.prisma.tenantModule.findUnique({
      where: {
        tenantId_moduleId: {
          tenantId,
          moduleId: moduleRecord.id,
        },
      },
    });

    if (!existing || !existing.enabled) {
      return { message: 'Module is already disabled' };
    }

    return this.prisma.tenantModule.update({
      where: { id: existing.id },
      data: {
        enabled: false,
        disabledAt: new Date(),
      },
    });
  }

  async updateSettings(tenantId: string, settings: Record<string, any>) {
    await this.findById(tenantId);

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });

    const currentSettings =
      tenant?.settings && typeof tenant.settings === 'object'
        ? (tenant.settings as Record<string, any>)
        : {};

    const mergedSettings = { ...currentSettings, ...settings };

    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: { settings: mergedSettings },
    });
  }

  async onboardTenant(
    dto: CreateTenantDto,
    ownerUserId: string,
  ) {
    const tenant = await this.prisma.$transaction(async (tx) => {
      // Create tenant with defaults
      const newTenant = await tx.tenant.create({
        data: {
          name: dto.name,
          slug: dto.slug,
          plan: dto.plan || 'FREE',
          timezone: dto.timezone || 'UTC',
          locale: dto.locale || 'en',
          status: 'ACTIVE',
          settings: {},
          metadata: {},
        },
      });

      // Seed default roles
      const roles = await Promise.all(
        TenantService.DEFAULT_ROLES.map((role) =>
          tx.role.create({
            data: {
              tenantId: newTenant.id,
              ...role,
            },
          }),
        ),
      );

      const adminRole = roles.find((r) => r.name === 'admin');

      // Assign owner to tenant with admin role
      if (adminRole) {
        await tx.tenantUser.create({
          data: {
            tenantId: newTenant.id,
            userId: ownerUserId,
            roleId: adminRole.id,
            isOwner: true,
            status: 'ACTIVE',
          },
        });
      }

      // Enable default modules
      const coreModules = await tx.module.findMany({
        where: {
          slug: { in: TenantService.DEFAULT_MODULE_SLUGS },
        },
      });

      if (coreModules.length > 0) {
        await tx.tenantModule.createMany({
          data: coreModules.map((mod) => ({
            tenantId: newTenant.id,
            moduleId: mod.id,
            enabled: true,
            config: {},
          })),
        });
      }

      // Seed a default workflow for tasks
      const workflow = await tx.workflow.create({
        data: {
          tenantId: newTenant.id,
          name: 'Default Task Workflow',
          entity: 'task',
          isDefault: true,
        },
      });

      const statuses = await Promise.all([
        tx.workflowStatus.create({
          data: {
            workflowId: workflow.id,
            name: 'To Do',
            slug: 'todo',
            color: '#6B7280',
            sortOrder: 0,
            isInitial: true,
          },
        }),
        tx.workflowStatus.create({
          data: {
            workflowId: workflow.id,
            name: 'In Progress',
            slug: 'in-progress',
            color: '#3B82F6',
            sortOrder: 1,
          },
        }),
        tx.workflowStatus.create({
          data: {
            workflowId: workflow.id,
            name: 'In Review',
            slug: 'in-review',
            color: '#F59E0B',
            sortOrder: 2,
          },
        }),
        tx.workflowStatus.create({
          data: {
            workflowId: workflow.id,
            name: 'Done',
            slug: 'done',
            color: '#10B981',
            sortOrder: 3,
            isFinal: true,
          },
        }),
      ]);

      // Create transitions between statuses
      const [todo, inProgress, inReview, done] = statuses;
      await tx.workflowTransition.createMany({
        data: [
          { workflowId: workflow.id, fromStatusId: todo.id, toStatusId: inProgress.id },
          { workflowId: workflow.id, fromStatusId: inProgress.id, toStatusId: inReview.id },
          { workflowId: workflow.id, fromStatusId: inReview.id, toStatusId: done.id },
          { workflowId: workflow.id, fromStatusId: inReview.id, toStatusId: inProgress.id },
          { workflowId: workflow.id, fromStatusId: inProgress.id, toStatusId: todo.id },
        ],
      });

      return newTenant;
    });

    this.logger.log(`Tenant onboarded: ${tenant.slug} (${tenant.id})`);
    return tenant;
  }

  async listTenants(options?: {
    page?: number;
    limit?: number;
    status?: string;
  }) {
    const page = options?.page || 1;
    const limit = options?.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = { deletedAt: null };
    if (options?.status) {
      where.status = options.status;
    }

    const [tenants, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { users: true, projects: true },
          },
        },
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return {
      data: tenants,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
