import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { PaginatedResult } from '@common/interfaces';
import { CreateTaskDto, UpdateTaskDto, QueryTaskDto, TaskStatus } from '../dto';

/**
 * Defines allowed workflow transitions for task statuses.
 * Each key maps to an array of statuses it can transition to.
 */
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  [TaskStatus.BACKLOG]: [TaskStatus.TODO, TaskStatus.CANCELLED],
  [TaskStatus.TODO]: [TaskStatus.IN_PROGRESS, TaskStatus.BACKLOG, TaskStatus.CANCELLED],
  [TaskStatus.IN_PROGRESS]: [TaskStatus.IN_REVIEW, TaskStatus.TODO, TaskStatus.CANCELLED],
  [TaskStatus.IN_REVIEW]: [TaskStatus.DONE, TaskStatus.IN_PROGRESS, TaskStatus.CANCELLED],
  [TaskStatus.DONE]: [TaskStatus.TODO],
  [TaskStatus.CANCELLED]: [TaskStatus.BACKLOG, TaskStatus.TODO],
};

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(tenantId: string, userId: string, dto: CreateTaskDto) {
    this.prisma.setTenantId(tenantId);

    // Verify project exists in tenant
    const project = await this.prisma.project.findFirst({
      where: { id: dto.projectId, tenantId },
    });
    if (!project) {
      throw new NotFoundException(`Project with ID "${dto.projectId}" not found`);
    }

    // Verify parent task if provided
    if (dto.parentId) {
      const parent = await this.prisma.task.findFirst({
        where: { id: dto.parentId, projectId: dto.projectId, tenantId },
      });
      if (!parent) {
        throw new NotFoundException(`Parent task with ID "${dto.parentId}" not found`);
      }
    }

    const task = await this.prisma.task.create({
      data: {
        title: dto.title,
        description: dto.description,
        projectId: dto.projectId,
        status: dto.status ?? TaskStatus.BACKLOG,
        priority: (dto.priority as any) ?? 'MEDIUM',
        estimatedHours: dto.estimatedHours,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        parentId: dto.parentId,
        milestoneId: dto.milestoneId,
        tenantId,
        ...(dto.assigneeIds?.length && {
          assignments: {
            create: dto.assigneeIds.map((assigneeId) => ({
              userId: assigneeId,
            })),
          },
        }),
      },
      include: {
        project: { select: { id: true, name: true, code: true } },
        assignments: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } },
        parent: { select: { id: true, title: true } },
      },
    });

    this.logger.log(`Task created: ${task.id} in project ${dto.projectId}`);
    this.eventEmitter.emit('task.created', { task, tenantId, userId });

    return task;
  }

  async findAll(
    tenantId: string,
    query: QueryTaskDto,
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const {
      page = 1,
      perPage = 20,
      status,
      priority,
      assigneeId,
      projectId,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;

    const where: Record<string, any> = { tenantId };

    if (status) where.status = status;
    if (priority) where.priority = priority;
    if (projectId) where.projectId = projectId;

    if (assigneeId) {
      where.assignments = { some: { userId: assigneeId } };
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: {
          project: { select: { id: true, name: true, code: true } },
          assignments: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } },
          parent: { select: { id: true, title: true } },
          _count: { select: { subtasks: true, dependencies: true } },
        },
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
      this.prisma.task.count({ where }),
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

    const task = await this.prisma.task.findFirst({
      where: { id, tenantId },
      include: {
        project: { select: { id: true, name: true, code: true } },
        assignments: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } },
        parent: { select: { id: true, title: true } },
        subtasks: {
          include: {
            assignments: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
          },
          orderBy: { createdAt: 'asc' },
        },
        dependencies: {
          include: {
            dependsOn: { select: { id: true, title: true, status: true } },
          },
        },
        _count: { select: { subtasks: true, dependencies: true } },
      },
    });

    if (!task) {
      throw new NotFoundException(`Task with ID "${id}" not found`);
    }

    return task;
  }

  async update(tenantId: string, id: string, userId: string, dto: UpdateTaskDto) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.task.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Task with ID "${id}" not found`);
    }

    // Validate status transition if status is changing
    if (dto.status && dto.status !== existing.status) {
      this.validateStatusTransition(existing.status, dto.status);
    }

    const { assigneeIds, startDate, dueDate, priority, status, ...updateData } = dto;

    const task = await this.prisma.task.update({
      where: { id },
      data: {
        ...updateData,
        ...(status && { status }),
        ...(priority && { priority: priority as any }),
        ...(startDate && { startDate: new Date(startDate) }),
        ...(dueDate && { dueDate: new Date(dueDate) }),
      },
      include: {
        project: { select: { id: true, name: true, code: true } },
        assignments: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } } },
      },
    });

    this.logger.log(`Task updated: ${id} by user ${userId}`);
    this.eventEmitter.emit('task.updated', { task, tenantId, userId, changes: dto });

    return task;
  }

  async delete(tenantId: string, id: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.task.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Task with ID "${id}" not found`);
    }

    await this.prisma.task.delete({ where: { id } });

    this.logger.log(`Task soft-deleted: ${id} by user ${userId}`);
    this.eventEmitter.emit('task.deleted', { taskId: id, tenantId, userId });

    return { deleted: true };
  }

  async assignUser(tenantId: string, taskId: string, userId: string, performedBy: string) {
    this.prisma.setTenantId(tenantId);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, tenantId },
    });

    if (!task) {
      throw new NotFoundException(`Task with ID "${taskId}" not found`);
    }

    const existingAssignment = await this.prisma.taskAssignment.findFirst({
      where: { taskId, userId },
    });

    if (existingAssignment) {
      throw new BadRequestException('User is already assigned to this task');
    }

    const assignment = await this.prisma.taskAssignment.create({
      data: { taskId, userId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    this.logger.log(`User ${userId} assigned to task ${taskId}`);
    this.eventEmitter.emit('task.user.assigned', { taskId, userId, tenantId, performedBy });

    return assignment;
  }

  async unassignUser(tenantId: string, taskId: string, userId: string, performedBy: string) {
    this.prisma.setTenantId(tenantId);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, tenantId },
    });

    if (!task) {
      throw new NotFoundException(`Task with ID "${taskId}" not found`);
    }

    const assignment = await this.prisma.taskAssignment.findFirst({
      where: { taskId, userId },
    });

    if (!assignment) {
      throw new NotFoundException('User is not assigned to this task');
    }

    await this.prisma.taskAssignment.delete({ where: { id: assignment.id } });

    this.logger.log(`User ${userId} unassigned from task ${taskId}`);
    this.eventEmitter.emit('task.user.unassigned', { taskId, userId, tenantId, performedBy });

    return { removed: true };
  }

  async addDependency(tenantId: string, taskId: string, dependencyId: string) {
    this.prisma.setTenantId(tenantId);

    if (taskId === dependencyId) {
      throw new BadRequestException('A task cannot depend on itself');
    }

    const [task, dependency] = await Promise.all([
      this.prisma.task.findFirst({ where: { id: taskId, tenantId } }),
      this.prisma.task.findFirst({ where: { id: dependencyId, tenantId } }),
    ]);

    if (!task) {
      throw new NotFoundException(`Task with ID "${taskId}" not found`);
    }
    if (!dependency) {
      throw new NotFoundException(`Dependency task with ID "${dependencyId}" not found`);
    }

    const existing = await this.prisma.taskDependency.findFirst({
      where: { taskId, dependsOnTaskId: dependencyId },
    });

    if (existing) {
      throw new BadRequestException('This dependency already exists');
    }

    // Check for circular dependencies
    const hasCircular = await this.detectCircularDependency(taskId, dependencyId);
    if (hasCircular) {
      throw new BadRequestException('Adding this dependency would create a circular reference');
    }

    const dep = await this.prisma.taskDependency.create({
      data: { taskId, dependsOnTaskId: dependencyId },
      include: {
        dependsOn: { select: { id: true, title: true, status: true } },
      },
    });

    this.logger.log(`Dependency added: task ${taskId} depends on ${dependencyId}`);
    this.eventEmitter.emit('task.dependency.added', { taskId, dependencyId, tenantId });

    return dep;
  }

  async removeDependency(tenantId: string, taskId: string, dependencyId: string) {
    this.prisma.setTenantId(tenantId);

    const dep = await this.prisma.taskDependency.findFirst({
      where: { taskId, dependsOnTaskId: dependencyId },
    });

    if (!dep) {
      throw new NotFoundException('Dependency not found');
    }

    await this.prisma.taskDependency.delete({ where: { id: dep.id } });

    this.logger.log(`Dependency removed: task ${taskId} no longer depends on ${dependencyId}`);

    return { removed: true };
  }

  async moveStatus(tenantId: string, taskId: string, newStatus: TaskStatus, userId: string) {
    this.prisma.setTenantId(tenantId);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, tenantId },
    });

    if (!task) {
      throw new NotFoundException(`Task with ID "${taskId}" not found`);
    }

    this.validateStatusTransition(task.status, newStatus);

    const updated = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        status: newStatus,
        ...(newStatus === TaskStatus.DONE && { completedAt: new Date() }),
      },
      include: {
        project: { select: { id: true, name: true } },
        assignments: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
      },
    });

    this.logger.log(`Task ${taskId} moved from ${task.status} to ${newStatus}`);
    this.eventEmitter.emit('task.status.changed', {
      task: updated,
      previousStatus: task.status,
      newStatus,
      tenantId,
      userId,
    });

    return updated;
  }

  async getTaskTree(tenantId: string, taskId: string) {
    this.prisma.setTenantId(tenantId);

    const task = await this.prisma.task.findFirst({
      where: { id: taskId, tenantId },
      include: {
        assignments: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        subtasks: {
          include: {
            assignments: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
            subtasks: {
              include: {
                assignments: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
              },
            },
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundException(`Task with ID "${taskId}" not found`);
    }

    return task;
  }

  async bulkStatusUpdate(
    tenantId: string,
    taskIds: string[],
    newStatus: TaskStatus,
    userId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const tasks = await this.prisma.task.findMany({
      where: { id: { in: taskIds }, tenantId },
    });

    if (tasks.length !== taskIds.length) {
      const foundIds = tasks.map((t) => t.id);
      const missingIds = taskIds.filter((id) => !foundIds.includes(id));
      throw new NotFoundException(`Tasks not found: ${missingIds.join(', ')}`);
    }

    // Validate transitions for all tasks
    const invalidTransitions: string[] = [];
    for (const task of tasks) {
      const allowed = ALLOWED_TRANSITIONS[task.status] ?? [];
      if (!allowed.includes(newStatus)) {
        invalidTransitions.push(
          `Task "${task.title}" (${task.id}): cannot move from ${task.status} to ${newStatus}`,
        );
      }
    }

    if (invalidTransitions.length > 0) {
      throw new BadRequestException({
        message: 'Some tasks cannot transition to the target status',
        errors: invalidTransitions,
      });
    }

    const result = await this.prisma.task.updateMany({
      where: { id: { in: taskIds }, tenantId },
      data: {
        status: newStatus,
        ...(newStatus === TaskStatus.DONE && { completedAt: new Date() }),
      },
    });

    this.logger.log(`Bulk status update: ${taskIds.length} tasks moved to ${newStatus}`);
    this.eventEmitter.emit('task.bulk.status.changed', {
      taskIds,
      newStatus,
      tenantId,
      userId,
    });

    return { updated: result.count };
  }

  private validateStatusTransition(currentStatus: string, newStatus: string): void {
    const allowed = ALLOWED_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestException(
        `Cannot transition from "${currentStatus}" to "${newStatus}". Allowed transitions: ${allowed.join(', ')}`,
      );
    }
  }

  private async detectCircularDependency(
    taskId: string,
    dependencyId: string,
  ): Promise<boolean> {
    const visited = new Set<string>();
    const queue = [taskId];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === dependencyId) {
        return false; // This is the direct dependency, not circular
      }
      if (visited.has(current)) continue;
      visited.add(current);

      // Find tasks that depend on the current task
      const dependents = await this.prisma.taskDependency.findMany({
        where: { dependsOnTaskId: current },
        select: { taskId: true },
      });

      for (const dep of dependents) {
        if (dep.taskId === dependencyId) {
          return true; // Circular dependency detected
        }
        queue.push(dep.taskId);
      }
    }

    return false;
  }
}
