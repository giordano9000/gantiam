import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { PaginatedResult } from '@common/interfaces';
import { CreateTimesheetDto, UpdateTimesheetDto, QueryTimesheetDto } from '../dto';

@Injectable()
export class TimesheetsService {
  private readonly logger = new Logger(TimesheetsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(tenantId: string, userId: string, dto: CreateTimesheetDto) {
    this.prisma.setTenantId(tenantId);

    // Verify project exists in tenant
    const project = await this.prisma.project.findFirst({
      where: { id: dto.projectId, tenantId },
    });
    if (!project) {
      throw new NotFoundException(`Project with ID "${dto.projectId}" not found`);
    }

    // Verify task belongs to project if provided
    if (dto.taskId) {
      const task = await this.prisma.task.findFirst({
        where: { id: dto.taskId, projectId: dto.projectId, tenantId },
      });
      if (!task) {
        throw new NotFoundException(
          `Task with ID "${dto.taskId}" not found in project "${dto.projectId}"`,
        );
      }
    }

    const entry = await this.prisma.timesheet.create({
      data: {
        projectId: dto.projectId,
        taskId: dto.taskId,
        userId,
        date: new Date(dto.date),
        hours: dto.hours,
        description: dto.description,
        billable: dto.billable ?? true,
        rate: dto.rate,
        tenantId,
      },
      include: {
        project: { select: { id: true, name: true, code: true } },
        task: { select: { id: true, title: true } },
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    this.logger.log(`Time entry created: ${entry.id} by user ${userId}`);
    this.eventEmitter.emit('timesheet.created', { entry, tenantId, userId });

    return entry;
  }

  async findAll(
    tenantId: string,
    query: QueryTimesheetDto,
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const {
      page = 1,
      perPage = 20,
      userId,
      projectId,
      startDate,
      endDate,
      billable,
      approved,
    } = query;

    const where: Record<string, any> = { tenantId };

    if (userId) where.userId = userId;
    if (projectId) where.projectId = projectId;
    if (billable !== undefined) where.billable = billable;
    if (approved !== undefined) where.approved = approved;

    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate);
      if (endDate) where.date.lte = new Date(endDate);
    }

    const [data, total] = await Promise.all([
      this.prisma.timesheet.findMany({
        where,
        include: {
          project: { select: { id: true, name: true, code: true } },
          task: { select: { id: true, title: true } },
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { date: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
      this.prisma.timesheet.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        perPage,
        lastPage: Math.ceil(total / perPage),
      },
    };
  }

  async findOne(tenantId: string, id: string) {
    this.prisma.setTenantId(tenantId);

    const entry = await this.prisma.timesheet.findFirst({
      where: { id, tenantId },
      include: {
        project: { select: { id: true, name: true, code: true } },
        task: { select: { id: true, title: true } },
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    if (!entry) {
      throw new NotFoundException(`Time entry with ID "${id}" not found`);
    }

    return entry;
  }

  async update(tenantId: string, id: string, userId: string, dto: UpdateTimesheetDto) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.timesheet.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Time entry with ID "${id}" not found`);
    }

    if (existing.approved) {
      throw new ForbiddenException('Cannot modify an approved time entry');
    }

    if (existing.userId !== userId) {
      throw new ForbiddenException('You can only edit your own time entries');
    }

    const entry = await this.prisma.timesheet.update({
      where: { id },
      data: {
        ...dto,
        date: dto.date ? new Date(dto.date) : undefined,
      },
      include: {
        project: { select: { id: true, name: true, code: true } },
        task: { select: { id: true, title: true } },
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    this.logger.log(`Time entry updated: ${id} by user ${userId}`);
    this.eventEmitter.emit('timesheet.updated', { entry, tenantId, userId });

    return entry;
  }

  async delete(tenantId: string, id: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.timesheet.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Time entry with ID "${id}" not found`);
    }

    if (existing.approved) {
      throw new ForbiddenException('Cannot delete an approved time entry');
    }

    await this.prisma.timesheet.delete({ where: { id } });

    this.logger.log(`Time entry deleted: ${id} by user ${userId}`);
    this.eventEmitter.emit('timesheet.deleted', { entryId: id, tenantId, userId });

    return { deleted: true };
  }

  async approve(tenantId: string, id: string, approvedById: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.timesheet.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Time entry with ID "${id}" not found`);
    }

    if (existing.approved) {
      throw new BadRequestException('Time entry is already approved');
    }

    const entry = await this.prisma.timesheet.update({
      where: { id },
      data: {
        approved: true,
        approvedAt: new Date(),
        approvedBy: approvedById,
      },
      include: {
        project: { select: { id: true, name: true } },
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    this.logger.log(`Time entry approved: ${id} by ${approvedById}`);
    this.eventEmitter.emit('timesheet.approved', { entry, tenantId, approvedById });

    return entry;
  }

  async getByDateRange(
    tenantId: string,
    startDate: string,
    endDate: string,
    userId?: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const where: Record<string, any> = {
      tenantId,
      date: {
        gte: new Date(startDate),
        lte: new Date(endDate),
      },
    };

    if (userId) where.userId = userId;

    return this.prisma.timesheet.findMany({
      where,
      include: {
        project: { select: { id: true, name: true, code: true } },
        task: { select: { id: true, title: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { date: 'asc' },
    });
  }

  async getByProject(tenantId: string, projectId: string) {
    this.prisma.setTenantId(tenantId);

    return this.prisma.timesheet.findMany({
      where: { projectId, tenantId },
      include: {
        task: { select: { id: true, title: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { date: 'desc' },
    });
  }

  async getByUser(tenantId: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    return this.prisma.timesheet.findMany({
      where: { userId, tenantId },
      include: {
        project: { select: { id: true, name: true, code: true } },
        task: { select: { id: true, title: true } },
      },
      orderBy: { date: 'desc' },
    });
  }

  async getSummary(
    tenantId: string,
    startDate: string,
    endDate: string,
    userId?: string,
    projectId?: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const where: Record<string, any> = {
      tenantId,
      date: {
        gte: new Date(startDate),
        lte: new Date(endDate),
      },
    };

    if (userId) where.userId = userId;
    if (projectId) where.projectId = projectId;

    const [totalAgg, billableAgg, byProject] = await Promise.all([
      this.prisma.timesheet.aggregate({
        where,
        _sum: { hours: true },
        _count: { id: true },
      }),
      this.prisma.timesheet.aggregate({
        where: { ...where, billable: true },
        _sum: { hours: true },
      }),
      this.prisma.timesheet.groupBy({
        by: ['projectId'],
        where,
        _sum: { hours: true },
        _count: { id: true },
      }),
    ]);

    // Fetch project names for the grouped results
    const projectIds = byProject.map((p) => p.projectId);
    const projects = projectIds.length
      ? await this.prisma.project.findMany({
          where: { id: { in: projectIds } },
          select: { id: true, name: true, code: true },
        })
      : [];

    const projectMap = new Map(projects.map((p) => [p.id, p]));

    const totalHours = Number(totalAgg._sum.hours ?? 0);
    const billableHours = Number(billableAgg._sum.hours ?? 0);

    return {
      totalHours,
      totalEntries: totalAgg._count.id,
      billableHours,
      nonBillableHours: totalHours - billableHours,
      byProject: byProject.map((item) => ({
        projectId: item.projectId,
        projectName: projectMap.get(item.projectId)?.name ?? 'Unknown',
        projectCode: projectMap.get(item.projectId)?.code,
        hours: Number(item._sum.hours ?? 0),
        entries: item._count.id,
      })),
    };
  }
}
