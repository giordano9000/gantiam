import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { CreateTagDto, UpdateTagDto } from '../dto';

@Injectable()
export class TagsService {
  private readonly logger = new Logger(TagsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(dto: CreateTagDto, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    // Check for duplicate name within tenant
    const existing = await this.prisma.tag.findFirst({
      where: { name: dto.name },
    });

    if (existing) {
      throw new ConflictException(`Tag "${dto.name}" already exists`);
    }

    const tag = await this.prisma.tag.create({
      data: {
        tenantId,
        name: dto.name,
        color: dto.color ?? '#6B7280',
        category: dto.category,
      },
    });

    this.eventEmitter.emit('tag.created', {
      tagId: tag.id,
      tenantId,
    });

    this.logger.log(`Tag "${dto.name}" created`);

    return tag;
  }

  async findAll(
    tenantId: string,
    category?: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const where: Record<string, unknown> = {};
    if (category) where.category = category;

    return this.prisma.tag.findMany({
      where,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
  }

  async findOne(tagId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const tag = await this.prisma.tag.findFirst({
      where: { id: tagId },
    });

    if (!tag) {
      throw new NotFoundException(`Tag ${tagId} not found`);
    }

    return tag;
  }

  async update(tagId: string, dto: UpdateTagDto, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    await this.findOne(tagId, tenantId);

    // Check for duplicate name if name is being updated
    if (dto.name) {
      const duplicate = await this.prisma.tag.findFirst({
        where: { name: dto.name, id: { not: tagId } },
      });
      if (duplicate) {
        throw new ConflictException(`Tag "${dto.name}" already exists`);
      }
    }

    return this.prisma.tag.update({
      where: { id: tagId },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.color && { color: dto.color }),
        ...(dto.category !== undefined && { category: dto.category }),
      },
    });
  }

  async delete(tagId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    await this.findOne(tagId, tenantId);

    // Remove all assignments first
    await this.prisma.tagAssignment.deleteMany({
      where: { tagId },
    });

    await this.prisma.tag.delete({
      where: { id: tagId },
    });

    this.eventEmitter.emit('tag.deleted', {
      tagId,
      tenantId,
    });

    this.logger.log(`Tag ${tagId} deleted`);

    return { success: true };
  }

  async assign(
    tagId: string,
    entity: string,
    entityId: string,
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    await this.findOne(tagId, tenantId);

    // Check for existing assignment
    const existing = await this.prisma.tagAssignment.findFirst({
      where: { tagId, entity, entityId },
    });

    if (existing) {
      throw new ConflictException('Tag is already assigned to this entity');
    }

    const assignment = await this.prisma.tagAssignment.create({
      data: {
        tagId,
        entity,
        entityId,
      },
      include: { tag: true },
    });

    this.eventEmitter.emit('tag.assigned', {
      tagId,
      entity,
      entityId,
      tenantId,
    });

    return assignment;
  }

  async remove(
    tagId: string,
    entity: string,
    entityId: string,
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const assignment = await this.prisma.tagAssignment.findFirst({
      where: { tagId, entity, entityId },
    });

    if (!assignment) {
      throw new NotFoundException('Tag assignment not found');
    }

    await this.prisma.tagAssignment.delete({
      where: { id: assignment.id },
    });

    this.eventEmitter.emit('tag.removed', {
      tagId,
      entity,
      entityId,
      tenantId,
    });

    return { success: true };
  }

  async getByEntity(entity: string, entityId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const assignments = await this.prisma.tagAssignment.findMany({
      where: { entity, entityId },
      include: { tag: true },
      orderBy: { tag: { name: 'asc' } },
    });

    return assignments.map((a) => a.tag);
  }

  async getEntitiesByTag(
    tagId: string,
    tenantId: string,
    entity?: string,
  ) {
    this.prisma.setTenantId(tenantId);

    await this.findOne(tagId, tenantId);

    const where: Record<string, unknown> = { tagId };
    if (entity) where.entity = entity;

    return this.prisma.tagAssignment.findMany({
      where,
      select: { entity: true, entityId: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
