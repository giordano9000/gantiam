import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@infrastructure/database/prisma.service';

export interface KPIs {
  totalProjects: number;
  activeProjects: number;
  totalTasks: number;
  completedTasks: number;
  totalHoursLogged: number;
  billableHours: number;
  totalRevenue: number;
  overdueInvoices: number;
}

export interface ProjectProgress {
  projectId: string;
  projectName: string;
  totalTasks: number;
  completedTasks: number;
  progressPercent: number;
  status: string;
  endDate: Date | null;
}

export interface ResourceUtilization {
  userId: string;
  userName: string;
  totalHours: number;
  billableHours: number;
  utilizationPercent: number;
  projectCount: number;
}

export interface TimeTrackingAnalytics {
  dailyHours: Array<{ date: string; hours: number; billableHours: number }>;
  totalHours: number;
  totalBillableHours: number;
  averageDailyHours: number;
  topProjects: Array<{ projectId: string; projectName: string; hours: number }>;
  topUsers: Array<{ userId: string; userName: string; hours: number }>;
}

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getKPIs(tenantId: string): Promise<KPIs> {
    this.prisma.setTenantId(tenantId);

    const [
      totalProjects,
      activeProjects,
      totalTasks,
      completedTasks,
      timesheetAgg,
      billableTimesheetAgg,
      revenueAgg,
      overdueInvoices,
    ] = await Promise.all([
      this.prisma.project.count(),
      this.prisma.project.count({
        where: { status: { in: ['ACTIVE'] } },
      }),
      this.prisma.task.count(),
      this.prisma.task.count({
        where: { status: 'done' },
      }),
      // Timesheet has `hours` (Decimal) and `billable` (Boolean), not `billableHours`.
      // Sum all hours:
      this.prisma.timesheet.aggregate({
        _sum: { hours: true },
      }),
      // Sum billable hours separately by filtering on billable = true:
      this.prisma.timesheet.aggregate({
        where: { billable: true },
        _sum: { hours: true },
      }),
      this.prisma.invoice.aggregate({
        where: { status: 'PAID' },
        _sum: { total: true },
      }),
      this.prisma.invoice.count({
        where: { status: 'OVERDUE' },
      }),
    ]);

    return {
      totalProjects,
      activeProjects,
      totalTasks,
      completedTasks,
      totalHoursLogged: Number(timesheetAgg._sum.hours ?? 0),
      billableHours: Number(billableTimesheetAgg._sum.hours ?? 0),
      totalRevenue: Number(revenueAgg._sum.total ?? 0),
      overdueInvoices,
    };
  }

  async getProjectProgress(tenantId: string): Promise<ProjectProgress[]> {
    this.prisma.setTenantId(tenantId);

    const projects = await this.prisma.project.findMany({
      where: { status: { not: 'ARCHIVED' } },
      select: {
        id: true,
        name: true,
        status: true,
        endDate: true,
        _count: {
          select: { tasks: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const projectProgress: ProjectProgress[] = [];

    for (const project of projects) {
      const completedTasks = await this.prisma.task.count({
        where: { projectId: project.id, status: 'done' },
      });

      const totalTasks = project._count.tasks;
      const progressPercent =
        totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      projectProgress.push({
        projectId: project.id,
        projectName: project.name,
        totalTasks,
        completedTasks,
        progressPercent,
        status: project.status,
        endDate: project.endDate,
      });
    }

    return projectProgress;
  }

  async getResourceUtilization(
    tenantId: string,
    dateRange: { startDate: string; endDate: string },
  ): Promise<ResourceUtilization[]> {
    this.prisma.setTenantId(tenantId);

    const startDate = new Date(dateRange.startDate);
    const endDate = new Date(dateRange.endDate);

    // Calculate total available working hours in range
    const totalDays = Math.ceil(
      (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    const workingDays = Math.round(totalDays * (5 / 7)); // Rough approximation
    const availableHours = workingDays * 8;

    // Timesheet has `hours` and `billable` (boolean), not `billableHours`.
    // Group by userId to get total hours.
    const timesheets = await this.prisma.timesheet.groupBy({
      by: ['userId'],
      where: {
        date: { gte: startDate, lte: endDate },
      },
      _sum: { hours: true },
    });

    // Also get billable hours per user
    const billableTimesheets = await this.prisma.timesheet.groupBy({
      by: ['userId'],
      where: {
        date: { gte: startDate, lte: endDate },
        billable: true,
      },
      _sum: { hours: true },
    });

    const billableMap = new Map<string, number>();
    for (const entry of billableTimesheets) {
      billableMap.set(entry.userId, Number(entry._sum.hours ?? 0));
    }

    const utilization: ResourceUtilization[] = [];

    for (const entry of timesheets) {
      const user = await this.prisma.user.findUnique({
        where: { id: entry.userId },
        select: { id: true, firstName: true, lastName: true },
      });

      if (!user) continue;

      const projectCount = await this.prisma.timesheet.groupBy({
        by: ['projectId'],
        where: {
          userId: entry.userId,
          date: { gte: startDate, lte: endDate },
        },
      });

      const totalHours = Number(entry._sum.hours ?? 0);

      utilization.push({
        userId: user.id,
        userName: `${user.firstName} ${user.lastName}`,
        totalHours,
        billableHours: billableMap.get(entry.userId) ?? 0,
        utilizationPercent:
          availableHours > 0
            ? Math.min(Math.round((totalHours / availableHours) * 100), 100)
            : 0,
        projectCount: projectCount.length,
      });
    }

    return utilization.sort(
      (a, b) => b.utilizationPercent - a.utilizationPercent,
    );
  }

  async getTimeTrackingAnalytics(
    tenantId: string,
    dateRange: { startDate: string; endDate: string },
  ): Promise<TimeTrackingAnalytics> {
    this.prisma.setTenantId(tenantId);

    const startDate = new Date(dateRange.startDate);
    const endDate = new Date(dateRange.endDate);

    const where = {
      date: { gte: startDate, lte: endDate },
    };

    // Daily breakdown: total hours per date
    const dailyData = await this.prisma.timesheet.groupBy({
      by: ['date'],
      where,
      _sum: { hours: true },
      orderBy: { date: 'asc' },
    });

    // Daily billable hours per date
    const dailyBillableData = await this.prisma.timesheet.groupBy({
      by: ['date'],
      where: { ...where, billable: true },
      _sum: { hours: true },
      orderBy: { date: 'asc' },
    });

    const billableDateMap = new Map<string, number>();
    for (const d of dailyBillableData) {
      billableDateMap.set(d.date.toISOString().split('T')[0], Number(d._sum.hours ?? 0));
    }

    const dailyHours = dailyData.map((d) => {
      const dateKey = d.date.toISOString().split('T')[0];
      return {
        date: dateKey,
        hours: Number(d._sum.hours ?? 0),
        billableHours: billableDateMap.get(dateKey) ?? 0,
      };
    });

    // Totals
    const totals = await this.prisma.timesheet.aggregate({
      where,
      _sum: { hours: true },
    });

    const billableTotals = await this.prisma.timesheet.aggregate({
      where: { ...where, billable: true },
      _sum: { hours: true },
    });

    const totalHours = Number(totals._sum.hours ?? 0);
    const totalBillableHours = Number(billableTotals._sum.hours ?? 0);
    const daysInRange = dailyHours.length || 1;

    // Top projects
    const projectData = await this.prisma.timesheet.groupBy({
      by: ['projectId'],
      where,
      _sum: { hours: true },
      orderBy: { _sum: { hours: 'desc' } },
      take: 10,
    });

    const topProjects: Array<{
      projectId: string;
      projectName: string;
      hours: number;
    }> = [];

    for (const entry of projectData) {
      const project = await this.prisma.project.findUnique({
        where: { id: entry.projectId },
        select: { id: true, name: true },
      });

      topProjects.push({
        projectId: entry.projectId,
        projectName: project?.name ?? 'Unknown',
        hours: Number(entry._sum.hours ?? 0),
      });
    }

    // Top users
    const userData = await this.prisma.timesheet.groupBy({
      by: ['userId'],
      where,
      _sum: { hours: true },
      orderBy: { _sum: { hours: 'desc' } },
      take: 10,
    });

    const topUsers: Array<{
      userId: string;
      userName: string;
      hours: number;
    }> = [];

    for (const entry of userData) {
      const user = await this.prisma.user.findUnique({
        where: { id: entry.userId },
        select: { id: true, firstName: true, lastName: true },
      });

      topUsers.push({
        userId: entry.userId,
        userName: user
          ? `${user.firstName} ${user.lastName}`
          : 'Unknown',
        hours: Number(entry._sum.hours ?? 0),
      });
    }

    return {
      dailyHours,
      totalHours,
      totalBillableHours,
      averageDailyHours: Math.round((totalHours / daysInRange) * 100) / 100,
      topProjects,
      topUsers,
    };
  }
}
