import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { PaginatedResult } from '@common/interfaces';
import { QueryAuditLogDto } from '../dto';

export interface AuditLogEntry {
  action: string;
  entity: string;
  entityId: string;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  userId: string;
  tenantId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditLogEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId,
          oldValues: entry.oldValues ? JSON.parse(JSON.stringify(entry.oldValues)) : undefined,
          newValues: entry.newValues ? JSON.parse(JSON.stringify(entry.newValues)) : undefined,
          userId: entry.userId,
          tenantId: entry.tenantId,
          ipAddress: entry.ipAddress,
          userAgent: entry.userAgent,
          metadata: entry.metadata ? JSON.parse(JSON.stringify(entry.metadata)) : undefined,
        },
      });

      this.logger.debug(
        `Audit log: ${entry.action} on ${entry.entity}:${entry.entityId} by user ${entry.userId}`,
      );
    } catch (error) {
      // Audit logging should never break the main flow
      this.logger.error(
        `Failed to create audit log entry: ${error.message}`,
        error.stack,
      );
    }
  }

  async query(
    tenantId: string,
    dto: QueryAuditLogDto,
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const page = dto.page ?? 1;
    const perPage = dto.perPage ?? 50;
    const skip = (page - 1) * perPage;

    const where: Record<string, unknown> = {};

    if (dto.entity) where.entity = dto.entity;
    if (dto.entityId) where.entityId = dto.entityId;
    if (dto.action) where.action = dto.action;
    if (dto.userId) where.userId = dto.userId;

    if (dto.startDate || dto.endDate) {
      const createdAt: Record<string, Date> = {};
      if (dto.startDate) createdAt.gte = new Date(dto.startDate);
      if (dto.endDate) createdAt.lte = new Date(dto.endDate);
      where.createdAt = createdAt;
    }

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: perPage,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        lastPage: Math.ceil(total / perPage),
        perPage,
      },
    };
  }

  async exportAsJson(
    tenantId: string,
    dto: QueryAuditLogDto,
  ): Promise<Record<string, unknown>[]> {
    this.prisma.setTenantId(tenantId);

    const where: Record<string, unknown> = {};

    if (dto.entity) where.entity = dto.entity;
    if (dto.entityId) where.entityId = dto.entityId;
    if (dto.action) where.action = dto.action;
    if (dto.userId) where.userId = dto.userId;

    if (dto.startDate || dto.endDate) {
      const createdAt: Record<string, Date> = {};
      if (dto.startDate) createdAt.gte = new Date(dto.startDate);
      if (dto.endDate) createdAt.lte = new Date(dto.endDate);
      where.createdAt = createdAt;
    }

    const logs = await this.prisma.auditLog.findMany({
      where,
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 10000, // Safety limit for exports
    });

    return logs.map((log) => ({
      id: log.id,
      action: log.action,
      entity: log.entity,
      entityId: log.entityId,
      oldValues: log.oldValues,
      newValues: log.newValues,
      user: log.user,
      ipAddress: log.ipAddress,
      userAgent: log.userAgent,
      metadata: log.metadata,
      createdAt: log.createdAt,
    }));
  }
}
