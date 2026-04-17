import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';

@Injectable()
export class WorkflowService {
  private readonly logger = new Logger(WorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private includeAll() {
    return {
      statuses: { orderBy: { sortOrder: 'asc' as const } },
      transitions: {
        include: { fromStatus: true, toStatus: true },
      },
    };
  }

  async create(
    data: {
      name: string;
      entity?: string;
    },
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.workflow.findFirst({
      where: { name: data.name },
    });

    if (existing) {
      throw new ConflictException(`Workflow "${data.name}" already exists`);
    }

    const workflow = await this.prisma.workflow.create({
      data: {
        tenantId,
        name: data.name,
        entity: data.entity ?? 'task',
      },
      include: this.includeAll(),
    });

    this.eventEmitter.emit('workflow.created', {
      workflowId: workflow.id,
      tenantId,
    });

    this.logger.log(`Workflow "${data.name}" created`);
    return workflow;
  }

  async findAll(tenantId: string, entity?: string) {
    this.prisma.setTenantId(tenantId);

    const where: Record<string, unknown> = {};
    if (entity) where.entity = entity;

    return this.prisma.workflow.findMany({
      where,
      include: this.includeAll(),
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(workflowId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const workflow = await this.prisma.workflow.findFirst({
      where: { id: workflowId },
      include: this.includeAll(),
    });

    if (!workflow) {
      throw new NotFoundException(`Workflow ${workflowId} not found`);
    }

    return workflow;
  }

  async update(
    workflowId: string,
    data: { name?: string },
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    await this.findOne(workflowId, tenantId);

    const updated = await this.prisma.workflow.update({
      where: { id: workflowId },
      data: {
        ...(data.name && { name: data.name }),
      },
      include: this.includeAll(),
    });

    this.eventEmitter.emit('workflow.updated', { workflowId, tenantId });
    return updated;
  }

  async delete(workflowId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);
    await this.findOne(workflowId, tenantId);

    await this.prisma.workflow.delete({ where: { id: workflowId } });

    this.eventEmitter.emit('workflow.deleted', { workflowId, tenantId });
    this.logger.log(`Workflow ${workflowId} deleted`);
    return { success: true };
  }

  async addStatus(
    workflowId: string,
    status: { name: string; slug: string; color?: string; sortOrder?: number; isFinal?: boolean; isInitial?: boolean },
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);
    await this.findOne(workflowId, tenantId);

    const existing = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: status.slug },
    });

    if (existing) {
      throw new ConflictException(`Status "${status.slug}" already exists in this workflow`);
    }

    await this.prisma.workflowStatus.create({
      data: {
        workflowId,
        name: status.name,
        slug: status.slug,
        color: status.color ?? '#6B7280',
        sortOrder: status.sortOrder ?? 0,
        isFinal: status.isFinal ?? false,
        isInitial: status.isInitial ?? false,
      },
    });

    return this.findOne(workflowId, tenantId);
  }

  async removeStatus(workflowId: string, statusSlug: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);
    await this.findOne(workflowId, tenantId);

    const status = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: statusSlug },
    });

    if (!status) {
      throw new NotFoundException(`Status "${statusSlug}" not found in this workflow`);
    }

    await this.prisma.workflowStatus.delete({ where: { id: status.id } });
    return this.findOne(workflowId, tenantId);
  }

  async addTransition(
    workflowId: string,
    transition: { fromSlug: string; toSlug: string; name?: string },
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);
    await this.findOne(workflowId, tenantId);

    const fromStatus = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: transition.fromSlug },
    });
    const toStatus = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: transition.toSlug },
    });

    if (!fromStatus) {
      throw new BadRequestException(`Source status "${transition.fromSlug}" does not exist`);
    }
    if (!toStatus) {
      throw new BadRequestException(`Target status "${transition.toSlug}" does not exist`);
    }

    const existing = await this.prisma.workflowTransition.findFirst({
      where: { workflowId, fromStatusId: fromStatus.id, toStatusId: toStatus.id },
    });

    if (existing) {
      throw new ConflictException('Transition already exists');
    }

    await this.prisma.workflowTransition.create({
      data: {
        workflowId,
        fromStatusId: fromStatus.id,
        toStatusId: toStatus.id,
        name: transition.name,
      },
    });

    return this.findOne(workflowId, tenantId);
  }

  async removeTransition(
    workflowId: string,
    fromSlug: string,
    toSlug: string,
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const fromStatus = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: fromSlug },
    });
    const toStatus = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: toSlug },
    });

    if (!fromStatus || !toStatus) {
      throw new NotFoundException('Status not found');
    }

    const transition = await this.prisma.workflowTransition.findFirst({
      where: { workflowId, fromStatusId: fromStatus.id, toStatusId: toStatus.id },
    });

    if (!transition) {
      throw new NotFoundException('Transition not found');
    }

    await this.prisma.workflowTransition.delete({ where: { id: transition.id } });
    return this.findOne(workflowId, tenantId);
  }

  async validateTransition(
    workflowId: string,
    currentStatusSlug: string,
    newStatusSlug: string,
    tenantId: string,
  ): Promise<boolean> {
    this.prisma.setTenantId(tenantId);

    const fromStatus = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: currentStatusSlug },
    });
    const toStatus = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: newStatusSlug },
    });

    if (!fromStatus || !toStatus) return false;

    const transition = await this.prisma.workflowTransition.findFirst({
      where: { workflowId, fromStatusId: fromStatus.id, toStatusId: toStatus.id },
    });

    return !!transition;
  }

  async getAvailableTransitions(
    workflowId: string,
    currentStatusSlug: string,
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const fromStatus = await this.prisma.workflowStatus.findFirst({
      where: { workflowId, slug: currentStatusSlug },
    });

    if (!fromStatus) return [];

    return this.prisma.workflowTransition.findMany({
      where: { workflowId, fromStatusId: fromStatus.id },
      include: { toStatus: true },
    });
  }

  async seedDefaultWorkflow(tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.workflow.findFirst({
      where: { name: 'Default Task Workflow' },
    });

    if (existing) {
      this.logger.log('Default workflow already exists, skipping seed');
      return this.findOne(existing.id, tenantId);
    }

    const workflow = await this.prisma.workflow.create({
      data: { tenantId, name: 'Default Task Workflow', entity: 'task', isDefault: true },
    });

    const statuses = [
      { name: 'Backlog', slug: 'backlog', color: '#6B7280', sortOrder: 0, isInitial: true, isFinal: false },
      { name: 'To Do', slug: 'todo', color: '#3B82F6', sortOrder: 1, isInitial: false, isFinal: false },
      { name: 'In Progress', slug: 'in_progress', color: '#F59E0B', sortOrder: 2, isInitial: false, isFinal: false },
      { name: 'In Review', slug: 'in_review', color: '#8B5CF6', sortOrder: 3, isInitial: false, isFinal: false },
      { name: 'Done', slug: 'done', color: '#10B981', sortOrder: 4, isInitial: false, isFinal: true },
      { name: 'Cancelled', slug: 'cancelled', color: '#EF4444', sortOrder: 5, isInitial: false, isFinal: true },
    ];

    const createdStatuses: Record<string, string> = {};
    for (const s of statuses) {
      const created = await this.prisma.workflowStatus.create({
        data: { workflowId: workflow.id, ...s },
      });
      createdStatuses[s.slug] = created.id;
    }

    const transitions = [
      { from: 'backlog', to: 'todo' },
      { from: 'todo', to: 'in_progress' },
      { from: 'in_progress', to: 'in_review' },
      { from: 'in_review', to: 'done' },
      { from: 'in_review', to: 'in_progress' },
      { from: 'todo', to: 'cancelled' },
      { from: 'in_progress', to: 'cancelled' },
      { from: 'backlog', to: 'cancelled' },
    ];

    for (const t of transitions) {
      await this.prisma.workflowTransition.create({
        data: {
          workflowId: workflow.id,
          fromStatusId: createdStatuses[t.from],
          toStatusId: createdStatuses[t.to],
        },
      });
    }

    return this.findOne(workflow.id, tenantId);
  }
}
