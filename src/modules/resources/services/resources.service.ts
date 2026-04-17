import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { CreateResourceDto, UpdateResourceDto, AllocateResourceDto } from '../dto';

@Injectable()
export class ResourcesService {
  private readonly logger = new Logger(ResourcesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(tenantId: string, dto: CreateResourceDto) {
    this.prisma.setTenantId(tenantId);

    // Check if resource profile already exists for this user
    const existing = await this.prisma.resource.findFirst({
      where: { userId: dto.userId, tenantId },
    });

    if (existing) {
      throw new ConflictException(
        `Resource profile already exists for user "${dto.userId}"`,
      );
    }

    const resource = await this.prisma.resource.create({
      data: {
        userId: dto.userId,
        weeklyCapacity: dto.weeklyCapacity ?? 40,
        hourlyRate: dto.hourlyRate,
        skills: dto.skills ?? [],
        department: dto.department,
        tenantId,
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    this.logger.log(`Resource profile created: ${resource.id} for user ${dto.userId}`);
    this.eventEmitter.emit('resource.created', { resource, tenantId });

    return resource;
  }

  async findAll(tenantId: string, page?: number, perPage?: number, department?: string) {
    this.prisma.setTenantId(tenantId);

    const p = page && page > 0 ? page : 1;
    const pp = perPage && perPage > 0 ? perPage : 20;

    const where: Record<string, any> = { tenantId };
    if (department) where.department = department;

    const [data, total] = await Promise.all([
      this.prisma.resource.findMany({
        where,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
          _count: { select: { allocations: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * pp,
        take: pp,
      }),
      this.prisma.resource.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page: p,
        perPage: pp,
        lastPage: Math.ceil(total / pp),
      },
    };
  }

  async findOne(tenantId: string, id: string) {
    this.prisma.setTenantId(tenantId);

    const resource = await this.prisma.resource.findFirst({
      where: { id, tenantId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        allocations: {
          include: {
            project: { select: { id: true, name: true, code: true, status: true } },
          },
          orderBy: { startDate: 'desc' },
        },
      },
    });

    if (!resource) {
      throw new NotFoundException(`Resource with ID "${id}" not found`);
    }

    return resource;
  }

  async update(tenantId: string, id: string, dto: UpdateResourceDto) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.resource.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Resource with ID "${id}" not found`);
    }

    const resource = await this.prisma.resource.update({
      where: { id },
      data: { ...dto },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    this.logger.log(`Resource updated: ${id}`);
    this.eventEmitter.emit('resource.updated', { resource, tenantId });

    return resource;
  }

  async delete(tenantId: string, id: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.resource.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Resource with ID "${id}" not found`);
    }

    // Check for active allocations
    const activeAllocations = await this.prisma.resourceAllocation.count({
      where: {
        resourceId: id,
        endDate: { gte: new Date() },
      },
    });

    if (activeAllocations > 0) {
      throw new ConflictException(
        `Cannot delete resource with ${activeAllocations} active allocation(s). Deallocate first.`,
      );
    }

    await this.prisma.resource.delete({ where: { id } });

    this.logger.log(`Resource deleted: ${id}`);
    this.eventEmitter.emit('resource.deleted', { resourceId: id, tenantId });

    return { deleted: true };
  }

  async allocate(tenantId: string, resourceId: string, dto: AllocateResourceDto) {
    this.prisma.setTenantId(tenantId);

    const resource = await this.prisma.resource.findFirst({
      where: { id: resourceId, tenantId },
    });

    if (!resource) {
      throw new NotFoundException(`Resource with ID "${resourceId}" not found`);
    }

    const project = await this.prisma.project.findFirst({
      where: { id: dto.projectId, tenantId },
    });

    if (!project) {
      throw new NotFoundException(`Project with ID "${dto.projectId}" not found`);
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    if (endDate <= startDate) {
      throw new BadRequestException('End date must be after start date');
    }

    // Check for overlapping allocations that would exceed capacity
    const overlapping = await this.prisma.resourceAllocation.findMany({
      where: {
        resourceId,
        OR: [
          { startDate: { lte: endDate }, endDate: { gte: startDate } },
        ],
      },
    });

    const currentAllocatedHours = overlapping.reduce(
      (sum, alloc) => sum + Number(alloc.hoursPerWeek),
      0,
    );

    if (currentAllocatedHours + dto.hoursPerWeek > Number(resource.weeklyCapacity)) {
      throw new BadRequestException(
        `Allocation would exceed weekly capacity. Available: ${Number(resource.weeklyCapacity) - currentAllocatedHours}h, ` +
        `Requested: ${dto.hoursPerWeek}h`,
      );
    }

    const allocation = await this.prisma.resourceAllocation.create({
      data: {
        resourceId,
        projectId: dto.projectId,
        hoursPerWeek: dto.hoursPerWeek,
        startDate,
        endDate,
        role: dto.notes,
      },
      include: {
        project: { select: { id: true, name: true, code: true } },
        resource: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });

    this.logger.log(`Resource ${resourceId} allocated to project ${dto.projectId}`);
    this.eventEmitter.emit('resource.allocated', { allocation, tenantId });

    return allocation;
  }

  async deallocate(tenantId: string, resourceId: string, allocationId: string) {
    this.prisma.setTenantId(tenantId);

    const resource = await this.prisma.resource.findFirst({
      where: { id: resourceId, tenantId },
    });

    if (!resource) {
      throw new NotFoundException(`Resource with ID "${resourceId}" not found`);
    }

    const allocation = await this.prisma.resourceAllocation.findFirst({
      where: { id: allocationId, resourceId },
    });

    if (!allocation) {
      throw new NotFoundException(`Allocation with ID "${allocationId}" not found`);
    }

    await this.prisma.resourceAllocation.delete({ where: { id: allocationId } });

    this.logger.log(`Allocation ${allocationId} removed from resource ${resourceId}`);
    this.eventEmitter.emit('resource.deallocated', { allocationId, resourceId, tenantId });

    return { removed: true };
  }

  async getAvailability(tenantId: string, resourceId: string, startDate: string, endDate: string) {
    this.prisma.setTenantId(tenantId);

    const resource = await this.prisma.resource.findFirst({
      where: { id: resourceId, tenantId },
    });

    if (!resource) {
      throw new NotFoundException(`Resource with ID "${resourceId}" not found`);
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    const allocations = await this.prisma.resourceAllocation.findMany({
      where: {
        resourceId,
        OR: [
          { startDate: { lte: end }, endDate: { gte: start } },
        ],
      },
      include: {
        project: { select: { id: true, name: true, code: true } },
      },
      orderBy: { startDate: 'asc' },
    });

    const totalAllocatedHoursPerWeek = allocations.reduce(
      (sum, alloc) => sum + Number(alloc.hoursPerWeek),
      0,
    );
    const weeklyCapacity = Number(resource.weeklyCapacity);

    return {
      resourceId,
      weeklyCapacity,
      allocatedHoursPerWeek: totalAllocatedHoursPerWeek,
      availableHoursPerWeek: Math.max(0, weeklyCapacity - totalAllocatedHoursPerWeek),
      utilizationPercent:
        weeklyCapacity > 0
          ? Math.round((totalAllocatedHoursPerWeek / weeklyCapacity) * 100)
          : 0,
      allocations,
      dateRange: { startDate, endDate },
    };
  }

  async getUtilization(tenantId: string, startDate: string, endDate: string) {
    this.prisma.setTenantId(tenantId);

    const start = new Date(startDate);
    const end = new Date(endDate);

    const resources = await this.prisma.resource.findMany({
      where: { tenantId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true } },
        allocations: {
          where: {
            OR: [
              { startDate: { lte: end }, endDate: { gte: start } },
            ],
          },
        },
      },
    });

    const utilization = resources.map((resource) => {
      const allocatedHours = resource.allocations.reduce(
        (sum, alloc) => sum + Number(alloc.hoursPerWeek),
        0,
      );
      const capacity = Number(resource.weeklyCapacity);

      return {
        resourceId: resource.id,
        user: resource.user,
        department: resource.department,
        weeklyCapacity: capacity,
        allocatedHoursPerWeek: allocatedHours,
        availableHoursPerWeek: Math.max(0, capacity - allocatedHours),
        utilizationPercent:
          capacity > 0
            ? Math.round((allocatedHours / capacity) * 100)
            : 0,
      };
    });

    const totalCapacity = resources.reduce((sum, r) => sum + Number(r.weeklyCapacity), 0);
    const totalAllocated = utilization.reduce((sum, u) => sum + u.allocatedHoursPerWeek, 0);

    return {
      dateRange: { startDate, endDate },
      summary: {
        totalResources: resources.length,
        totalWeeklyCapacity: totalCapacity,
        totalAllocatedHours: totalAllocated,
        totalAvailableHours: Math.max(0, totalCapacity - totalAllocated),
        overallUtilizationPercent:
          totalCapacity > 0 ? Math.round((totalAllocated / totalCapacity) * 100) : 0,
      },
      resources: utilization,
    };
  }

  async setAvailability(
    tenantId: string,
    resourceId: string,
    weeklyCapacity: number,
  ) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.resource.findFirst({
      where: { id: resourceId, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Resource with ID "${resourceId}" not found`);
    }

    const resource = await this.prisma.resource.update({
      where: { id: resourceId },
      data: { weeklyCapacity },
      include: {
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    this.logger.log(`Resource ${resourceId} availability set to ${weeklyCapacity}h/week`);
    this.eventEmitter.emit('resource.availability.changed', { resource, tenantId });

    return resource;
  }
}
