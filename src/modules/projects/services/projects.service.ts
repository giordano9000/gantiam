import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { PaginatedResult } from '@common/interfaces';
import { CreateProjectDto, UpdateProjectDto, QueryProjectDto } from '../dto';

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(tenantId: string, userId: string, dto: CreateProjectDto) {
    this.prisma.setTenantId(tenantId);

    if (dto.code) {
      const existing = await this.prisma.project.findFirst({
        where: { code: dto.code, tenantId },
      });
      if (existing) {
        throw new ConflictException(`Project with code "${dto.code}" already exists`);
      }
    }

    const project = await this.prisma.project.create({
      data: {
        name: dto.name,
        description: dto.description,
        code: dto.code ?? `PRJ-${Date.now()}`,
        status: (dto.status as any) ?? 'PLANNING',
        priority: (dto.priority as any) ?? 'MEDIUM',
        clientId: dto.clientId,
        budget: dto.budget,
        currency: dto.currency ?? 'USD',
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        tenantId,
      },
      include: {
        client: true,
      },
    });

    this.logger.log(`Project created: ${project.id} by user ${userId} in tenant ${tenantId}`);
    this.eventEmitter.emit('project.created', { project, tenantId, userId });

    return project;
  }

  async findAll(
    tenantId: string,
    query: QueryProjectDto,
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const {
      page = 1,
      perPage = 20,
      status,
      priority,
      clientId,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;

    const where: Record<string, any> = { tenantId };

    if (status) {
      where.status = status;
    }

    if (priority) {
      where.priority = priority;
    }

    if (clientId) {
      where.clientId = clientId;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        include: {
          client: true,
          _count: { select: { tasks: true, projectTeams: true } },
        },
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
      this.prisma.project.count({ where }),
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

    const project = await this.prisma.project.findFirst({
      where: { id, tenantId },
      include: {
        client: true,
        projectTeams: { include: { team: true } },
        tasks: {
          where: { parentId: null },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        _count: { select: { tasks: true, projectTeams: true } },
      },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    return project;
  }

  async update(tenantId: string, id: string, userId: string, dto: UpdateProjectDto) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.project.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    if (dto.code && dto.code !== existing.code) {
      const codeConflict = await this.prisma.project.findFirst({
        where: { code: dto.code, tenantId, id: { not: id } },
      });
      if (codeConflict) {
        throw new ConflictException(`Project with code "${dto.code}" already exists`);
      }
    }

    const { startDate, endDate, status, priority, ...rest } = dto;
    const project = await this.prisma.project.update({
      where: { id },
      data: {
        ...rest,
        ...(status && { status: status as any }),
        ...(priority && { priority: priority as any }),
        ...(startDate && { startDate: new Date(startDate) }),
        ...(endDate && { endDate: new Date(endDate) }),
      },
      include: {
        client: true,
      },
    });

    this.logger.log(`Project updated: ${id} by user ${userId}`);
    this.eventEmitter.emit('project.updated', { project, tenantId, userId, changes: dto });

    return project;
  }

  async delete(tenantId: string, id: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.project.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Project with ID "${id}" not found`);
    }

    await this.prisma.project.delete({
      where: { id },
    });

    this.logger.log(`Project soft-deleted: ${id} by user ${userId}`);
    this.eventEmitter.emit('project.deleted', { projectId: id, tenantId, userId });

    return { deleted: true };
  }

  async assignTeam(tenantId: string, projectId: string, teamId: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    const project = await this.prisma.project.findFirst({
      where: { id: projectId, tenantId },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID "${projectId}" not found`);
    }

    const existingAssignment = await this.prisma.projectTeam.findFirst({
      where: { projectId, teamId },
    });

    if (existingAssignment) {
      throw new ConflictException('Team is already assigned to this project');
    }

    const assignment = await this.prisma.projectTeam.create({
      data: { projectId, teamId },
      include: { team: true, project: true },
    });

    this.logger.log(`Team ${teamId} assigned to project ${projectId}`);
    this.eventEmitter.emit('project.team.assigned', { projectId, teamId, tenantId, userId });

    return assignment;
  }

  async removeTeam(tenantId: string, projectId: string, teamId: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    const project = await this.prisma.project.findFirst({
      where: { id: projectId, tenantId },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID "${projectId}" not found`);
    }

    const assignment = await this.prisma.projectTeam.findFirst({
      where: { projectId, teamId },
    });

    if (!assignment) {
      throw new NotFoundException('Team is not assigned to this project');
    }

    await this.prisma.projectTeam.delete({
      where: { id: assignment.id },
    });

    this.logger.log(`Team ${teamId} removed from project ${projectId}`);
    this.eventEmitter.emit('project.team.removed', { projectId, teamId, tenantId, userId });

    return { removed: true };
  }

  async getProjectStats(tenantId: string, projectId: string) {
    this.prisma.setTenantId(tenantId);

    const project = await this.prisma.project.findFirst({
      where: { id: projectId, tenantId },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID "${projectId}" not found`);
    }

    const [taskCounts, totalHours, teamCount] = await Promise.all([
      this.prisma.task.groupBy({
        by: ['status'],
        where: { projectId, tenantId },
        _count: { id: true },
      }),
      this.prisma.timesheet.aggregate({
        where: { projectId, tenantId },
        _sum: { hours: true },
      }),
      this.prisma.projectTeam.count({
        where: { projectId },
      }),
    ]);

    const tasksByStatus = taskCounts.reduce(
      (acc, item) => {
        acc[item.status] = item._count.id;
        return acc;
      },
      {} as Record<string, number>,
    );

    const totalTasks = Object.values(tasksByStatus).reduce((sum, count) => sum + count, 0);

    return {
      projectId,
      totalTasks,
      tasksByStatus,
      totalHoursLogged: Number(totalHours._sum.hours ?? 0),
      teamCount,
      budget: project.budget,
      currency: project.currency,
    };
  }
}
