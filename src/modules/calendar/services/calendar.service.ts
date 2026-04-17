import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@infrastructure/database/prisma.service';

export enum CalendarEventType {
  TASK_DUE = 'TASK_DUE',
  MILESTONE = 'MILESTONE',
  AVAILABILITY = 'AVAILABILITY',
  INVOICE_DUE = 'INVOICE_DUE',
  PROJECT_START = 'PROJECT_START',
  PROJECT_END = 'PROJECT_END',
}

export interface CalendarEvent {
  id: string;
  type: CalendarEventType;
  title: string;
  description?: string;
  startDate: Date;
  endDate?: Date;
  allDay: boolean;
  entityType: string;
  entityId: string;
  projectId?: string;
  projectName?: string;
  assigneeId?: string;
  assigneeName?: string;
  color?: string;
  metadata?: Record<string, unknown>;
}

export interface CalendarFilters {
  types?: CalendarEventType[];
  projectId?: string;
  assigneeId?: string;
}

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getEvents(
    tenantId: string,
    startDate: string,
    endDate: string,
    filters: CalendarFilters = {},
  ): Promise<CalendarEvent[]> {
    this.prisma.setTenantId(tenantId);

    const start = new Date(startDate);
    const end = new Date(endDate);

    const events: CalendarEvent[] = [];

    const requestedTypes = filters.types ?? Object.values(CalendarEventType);

    // Gather events in parallel where possible
    const promises: Promise<void>[] = [];

    if (requestedTypes.includes(CalendarEventType.TASK_DUE)) {
      promises.push(
        this.getTaskDueEvents(start, end, filters).then((taskEvents) => {
          events.push(...taskEvents);
        }),
      );
    }

    if (requestedTypes.includes(CalendarEventType.MILESTONE)) {
      promises.push(
        this.getMilestoneEvents(start, end, filters).then(
          (milestoneEvents) => {
            events.push(...milestoneEvents);
          },
        ),
      );
    }

    if (requestedTypes.includes(CalendarEventType.AVAILABILITY)) {
      promises.push(
        this.getAvailabilityEvents(start, end, filters).then(
          (availabilityEvents) => {
            events.push(...availabilityEvents);
          },
        ),
      );
    }

    if (requestedTypes.includes(CalendarEventType.INVOICE_DUE)) {
      promises.push(
        this.getInvoiceDueEvents(start, end, filters).then(
          (invoiceEvents) => {
            events.push(...invoiceEvents);
          },
        ),
      );
    }

    if (
      requestedTypes.includes(CalendarEventType.PROJECT_START) ||
      requestedTypes.includes(CalendarEventType.PROJECT_END)
    ) {
      promises.push(
        this.getProjectDateEvents(start, end, filters, requestedTypes).then(
          (projectEvents) => {
            events.push(...projectEvents);
          },
        ),
      );
    }

    await Promise.all(promises);

    // Sort by start date
    events.sort(
      (a, b) => a.startDate.getTime() - b.startDate.getTime(),
    );

    return events;
  }

  private async getTaskDueEvents(
    startDate: Date,
    endDate: Date,
    filters: CalendarFilters,
  ): Promise<CalendarEvent[]> {
    const where: Record<string, unknown> = {
      dueDate: { gte: startDate, lte: endDate },
      status: { not: 'cancelled' },
    };

    if (filters.projectId) where.projectId = filters.projectId;

    // Task does not have a direct assigneeId. Assignments go through TaskAssignment.
    // If filtering by assignee, filter via the assignments relation.
    if (filters.assigneeId) {
      where.assignments = {
        some: { userId: filters.assigneeId },
      };
    }

    const tasks = await this.prisma.task.findMany({
      where,
      include: {
        project: { select: { id: true, name: true } },
        assignments: {
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true },
            },
          },
          take: 1,
        },
      },
    });

    return tasks.map((task) => {
      const firstAssignment = task.assignments[0];
      const assigneeUser = firstAssignment?.user;
      return {
        id: `task-${task.id}`,
        type: CalendarEventType.TASK_DUE,
        title: task.title,
        description: task.description ?? undefined,
        startDate: task.dueDate!,
        allDay: true,
        entityType: 'task',
        entityId: task.id,
        projectId: task.project?.id,
        projectName: task.project?.name,
        assigneeId: assigneeUser?.id,
        assigneeName: assigneeUser
          ? `${assigneeUser.firstName} ${assigneeUser.lastName}`
          : undefined,
        color: this.getStatusColor(task.status),
        metadata: { status: task.status, priority: task.priority },
      };
    });
  }

  private async getMilestoneEvents(
    startDate: Date,
    endDate: Date,
    filters: CalendarFilters,
  ): Promise<CalendarEvent[]> {
    const where: Record<string, unknown> = {
      dueDate: { gte: startDate, lte: endDate },
    };

    if (filters.projectId) where.projectId = filters.projectId;

    const milestones = await this.prisma.milestone.findMany({
      where,
      include: {
        project: { select: { id: true, name: true } },
      },
    });

    return milestones.map((milestone) => ({
      id: `milestone-${milestone.id}`,
      type: CalendarEventType.MILESTONE,
      title: `Milestone: ${milestone.name}`,
      description: milestone.description ?? undefined,
      startDate: milestone.dueDate,
      allDay: true,
      entityType: 'milestone',
      entityId: milestone.id,
      projectId: milestone.project?.id,
      projectName: milestone.project?.name,
      color: milestone.completed ? '#10B981' : '#8B5CF6',
      metadata: { completed: milestone.completed },
    }));
  }

  private async getAvailabilityEvents(
    startDate: Date,
    endDate: Date,
    filters: CalendarFilters,
  ): Promise<CalendarEvent[]> {
    // ResourceAvailability has a single `date` field (not startDate/endDate ranges).
    // Filter entries whose date falls within the requested range.
    const where: Record<string, unknown> = {
      date: { gte: startDate, lte: endDate },
    };

    if (filters.assigneeId) {
      where.resource = { userId: filters.assigneeId };
    }

    try {
      const entries = await this.prisma.resourceAvailability.findMany({
        where,
        include: {
          resource: {
            include: {
              user: {
                select: { id: true, firstName: true, lastName: true },
              },
            },
          },
        },
      });

      return entries.map((entry) => ({
        id: `availability-${entry.id}`,
        type: CalendarEventType.AVAILABILITY,
        title: `${entry.resource.user.firstName} ${entry.resource.user.lastName} - ${entry.available ? 'Available' : 'Unavailable'}`,
        description: entry.reason ?? undefined,
        startDate: entry.date,
        endDate: undefined,
        allDay: true,
        entityType: 'resourceAvailability',
        entityId: entry.id,
        assigneeId: entry.resource.user.id,
        assigneeName: `${entry.resource.user.firstName} ${entry.resource.user.lastName}`,
        color: entry.available ? '#10B981' : '#EF4444',
        metadata: { available: entry.available, hours: Number(entry.hours) },
      }));
    } catch {
      // ResourceAvailability model may not exist yet
      return [];
    }
  }

  private async getInvoiceDueEvents(
    startDate: Date,
    endDate: Date,
    filters: CalendarFilters,
  ): Promise<CalendarEvent[]> {
    const where: Record<string, unknown> = {
      dueDate: { gte: startDate, lte: endDate },
      status: { in: ['SENT', 'OVERDUE'] },
    };

    if (filters.projectId) where.projectId = filters.projectId;

    const invoices = await this.prisma.invoice.findMany({
      where,
      include: {
        client: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
      },
    });

    return invoices.map((invoice) => ({
      id: `invoice-${invoice.id}`,
      type: CalendarEventType.INVOICE_DUE,
      title: `Invoice due: ${invoice.client?.name ?? 'Unknown'}`,
      description: `Total: ${invoice.currency ?? 'USD'} ${Number(invoice.total).toFixed(2)}`,
      startDate: invoice.dueDate,
      allDay: true,
      entityType: 'invoice',
      entityId: invoice.id,
      projectId: invoice.project?.id,
      projectName: invoice.project?.name,
      color: invoice.status === 'OVERDUE' ? '#EF4444' : '#F59E0B',
      metadata: {
        status: invoice.status,
        total: Number(invoice.total),
        currency: invoice.currency,
      },
    }));
  }

  private async getProjectDateEvents(
    startDate: Date,
    endDate: Date,
    filters: CalendarFilters,
    requestedTypes: CalendarEventType[],
  ): Promise<CalendarEvent[]> {
    const events: CalendarEvent[] = [];

    const where: Record<string, unknown> = {};
    if (filters.projectId) where.id = filters.projectId;

    const projects = await this.prisma.project.findMany({
      where,
      select: {
        id: true,
        name: true,
        startDate: true,
        endDate: true,
        status: true,
      },
    });

    for (const project of projects) {
      if (
        requestedTypes.includes(CalendarEventType.PROJECT_START) &&
        project.startDate &&
        project.startDate >= startDate &&
        project.startDate <= endDate
      ) {
        events.push({
          id: `project-start-${project.id}`,
          type: CalendarEventType.PROJECT_START,
          title: `Project starts: ${project.name}`,
          startDate: project.startDate,
          allDay: true,
          entityType: 'project',
          entityId: project.id,
          projectId: project.id,
          projectName: project.name,
          color: '#3B82F6',
          metadata: { status: project.status },
        });
      }

      if (
        requestedTypes.includes(CalendarEventType.PROJECT_END) &&
        project.endDate &&
        project.endDate >= startDate &&
        project.endDate <= endDate
      ) {
        events.push({
          id: `project-end-${project.id}`,
          type: CalendarEventType.PROJECT_END,
          title: `Project due: ${project.name}`,
          startDate: project.endDate,
          allDay: true,
          entityType: 'project',
          entityId: project.id,
          projectId: project.id,
          projectName: project.name,
          color: '#EF4444',
          metadata: { status: project.status },
        });
      }
    }

    return events;
  }

  private getStatusColor(status: string): string {
    const colors: Record<string, string> = {
      BACKLOG: '#6B7280',
      TODO: '#3B82F6',
      IN_PROGRESS: '#F59E0B',
      IN_REVIEW: '#8B5CF6',
      DONE: '#10B981',
      CANCELLED: '#EF4444',
    };
    return colors[status] ?? '#6B7280';
  }
}
