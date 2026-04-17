import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { PaginatedResult } from '@common/interfaces';
import { CreateTeamDto, UpdateTeamDto, AddTeamMemberDto } from '../dto';

@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(tenantId: string, userId: string, dto: CreateTeamDto) {
    this.prisma.setTenantId(tenantId);

    const team = await this.prisma.team.create({
      data: {
        name: dto.name,
        description: dto.description,
        tenantId,
        ...(dto.memberIds?.length && {
          members: {
            create: dto.memberIds.map((memberId) => ({
              userId: memberId,
              role: 'MEMBER',
            })),
          },
        }),
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        _count: { select: { members: true } },
      },
    });

    this.logger.log(`Team created: ${team.id} by user ${userId}`);
    this.eventEmitter.emit('team.created', { team, tenantId, userId });

    return team;
  }

  async findAll(
    tenantId: string,
    page?: number,
    perPage?: number,
    search?: string,
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const p = page && page > 0 ? page : 1;
    const pp = perPage && perPage > 0 ? perPage : 20;

    const where: Record<string, any> = { tenantId };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.team.findMany({
        where,
        include: {
          _count: { select: { members: true, projects: true } },
        },
        orderBy: { name: 'asc' },
        skip: (p - 1) * pp,
        take: pp,
      }),
      this.prisma.team.count({ where }),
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

    const team = await this.prisma.team.findFirst({
      where: { id, tenantId },
      include: {
        members: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        projects: {
          include: {
            project: { select: { id: true, name: true, code: true, status: true } },
          },
        },
        _count: { select: { members: true, projects: true } },
      },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${id}" not found`);
    }

    return team;
  }

  async update(tenantId: string, id: string, userId: string, dto: UpdateTeamDto) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.team.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Team with ID "${id}" not found`);
    }

    const team = await this.prisma.team.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        _count: { select: { members: true } },
      },
    });

    this.logger.log(`Team updated: ${id} by user ${userId}`);
    this.eventEmitter.emit('team.updated', { team, tenantId, userId });

    return team;
  }

  async delete(tenantId: string, id: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.team.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Team with ID "${id}" not found`);
    }

    await this.prisma.team.delete({ where: { id } });

    this.logger.log(`Team deleted: ${id} by user ${userId}`);
    this.eventEmitter.emit('team.deleted', { teamId: id, tenantId, userId });

    return { deleted: true };
  }

  async addMember(tenantId: string, teamId: string, dto: AddTeamMemberDto, performedBy: string) {
    this.prisma.setTenantId(tenantId);

    const team = await this.prisma.team.findFirst({
      where: { id: teamId, tenantId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    const existingMember = await this.prisma.teamMember.findFirst({
      where: { teamId, userId: dto.userId },
    });

    if (existingMember) {
      throw new ConflictException('User is already a member of this team');
    }

    const member = await this.prisma.teamMember.create({
      data: {
        teamId,
        userId: dto.userId,
        role: dto.role ?? 'MEMBER',
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    this.logger.log(`User ${dto.userId} added to team ${teamId}`);
    this.eventEmitter.emit('team.member.added', {
      teamId,
      userId: dto.userId,
      tenantId,
      performedBy,
    });

    return member;
  }

  async removeMember(tenantId: string, teamId: string, userId: string, performedBy: string) {
    this.prisma.setTenantId(tenantId);

    const team = await this.prisma.team.findFirst({
      where: { id: teamId, tenantId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    const member = await this.prisma.teamMember.findFirst({
      where: { teamId, userId },
    });

    if (!member) {
      throw new NotFoundException('User is not a member of this team');
    }

    await this.prisma.teamMember.delete({ where: { id: member.id } });

    this.logger.log(`User ${userId} removed from team ${teamId}`);
    this.eventEmitter.emit('team.member.removed', { teamId, userId, tenantId, performedBy });

    return { removed: true };
  }

  async getMembers(tenantId: string, teamId: string) {
    this.prisma.setTenantId(tenantId);

    const team = await this.prisma.team.findFirst({
      where: { id: teamId, tenantId },
    });

    if (!team) {
      throw new NotFoundException(`Team with ID "${teamId}" not found`);
    }

    return this.prisma.teamMember.findMany({
      where: { teamId },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { joinedAt: 'asc' },
    });
  }
}
