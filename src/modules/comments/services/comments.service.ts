import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { PaginatedResult } from '@common/interfaces';
import { CreateCommentDto, UpdateCommentDto } from '../dto';

@Injectable()
export class CommentsService {
  private readonly logger = new Logger(CommentsService.name);
  private readonly mentionRegex = /@([\w.-]+)/g;

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(
    dto: CreateCommentDto,
    tenantId: string,
    userId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    // Validate parent comment if provided
    if (dto.parentId) {
      const parent = await this.prisma.comment.findFirst({
        where: { id: dto.parentId, entity: dto.entity, entityId: dto.entityId },
      });
      if (!parent) {
        throw new NotFoundException(`Parent comment ${dto.parentId} not found`);
      }
    }

    const mentions = this.extractMentions(dto.body);

    const comment = await this.prisma.comment.create({
      data: {
        tenantId,
        entity: dto.entity,
        entityId: dto.entityId,
        body: dto.body,
        parentId: dto.parentId ?? null,
        userId,
        mentions: mentions.length > 0 ? mentions : [],
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });

    this.eventEmitter.emit('comment.created', {
      commentId: comment.id,
      tenantId,
      userId,
      entity: dto.entity,
      entityId: dto.entityId,
      parentId: dto.parentId,
    });

    // Process mentions
    if (mentions.length > 0) {
      await this.processMentions(
        mentions,
        comment.id,
        tenantId,
        userId,
        dto.entity,
        dto.entityId,
        (comment as any).user,
      );
    }

    this.logger.log(
      `Comment created on ${dto.entity}:${dto.entityId} by user ${userId}`,
    );

    return comment;
  }

  async update(
    commentId: string,
    dto: UpdateCommentDto,
    tenantId: string,
    userId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.comment.findFirst({
      where: { id: commentId },
    });

    if (!existing) {
      throw new NotFoundException(`Comment ${commentId} not found`);
    }

    if (existing.userId !== userId) {
      throw new ForbiddenException('You can only edit your own comments');
    }

    const mentions = this.extractMentions(dto.body);

    const updated = await this.prisma.comment.update({
      where: { id: commentId },
      data: {
        body: dto.body,
        mentions: mentions.length > 0 ? mentions : [],
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });

    this.eventEmitter.emit('comment.updated', {
      commentId,
      tenantId,
      userId,
      entity: existing.entity,
      entityId: existing.entityId,
    });

    return updated;
  }

  async delete(
    commentId: string,
    tenantId: string,
    userId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.comment.findFirst({
      where: { id: commentId },
    });

    if (!existing) {
      throw new NotFoundException(`Comment ${commentId} not found`);
    }

    if (existing.userId !== userId) {
      throw new ForbiddenException('You can only delete your own comments');
    }

    // Soft delete
    await this.prisma.comment.update({
      where: { id: commentId },
      data: { deletedAt: new Date(), body: '[deleted]' },
    });

    this.eventEmitter.emit('comment.deleted', {
      commentId,
      tenantId,
      userId,
      entity: existing.entity,
      entityId: existing.entityId,
    });

    this.logger.log(`Comment ${commentId} soft-deleted by user ${userId}`);

    return { success: true };
  }

  async getByEntity(
    entity: string,
    entityId: string,
    tenantId: string,
    options: { page?: number; perPage?: number } = {},
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const page = options.page ?? 1;
    const perPage = options.perPage ?? 20;
    const skip = (page - 1) * perPage;

    // Fetch top-level comments only (parentId is null)
    const where = { entity, entityId, parentId: null };

    const [data, total] = await Promise.all([
      this.prisma.comment.findMany({
        where,
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          replies: {
            include: {
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true,
                },
              },
              replies: {
                include: {
                  user: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      email: true,
                    },
                  },
                },
                orderBy: { createdAt: 'asc' },
              },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: perPage,
      }),
      this.prisma.comment.count({ where }),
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

  async getThread(commentId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        replies: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
            replies: {
              include: {
                user: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    email: true,
                  },
                },
              },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!comment) {
      throw new NotFoundException(`Comment ${commentId} not found`);
    }

    return comment;
  }

  private extractMentions(body: string): string[] {
    const mentions: string[] = [];
    let match: RegExpExecArray | null;

    while ((match = this.mentionRegex.exec(body)) !== null) {
      if (!mentions.includes(match[1])) {
        mentions.push(match[1]);
      }
    }

    // Reset regex lastIndex
    this.mentionRegex.lastIndex = 0;

    return mentions;
  }

  private async processMentions(
    mentionUsernames: string[],
    commentId: string,
    tenantId: string,
    authorUserId: string,
    entity: string,
    entityId: string,
    author: { firstName?: string; lastName?: string } | null,
  ): Promise<void> {
    try {
      // Look up mentioned users by email prefix or username
      const mentionedUsers = await this.prisma.user.findMany({
        where: {
          OR: mentionUsernames.map((username) => ({
            email: { startsWith: username },
          })),
        },
        select: { id: true, email: true },
      });

      const authorName = author
        ? `${author.firstName ?? ''} ${author.lastName ?? ''}`.trim()
        : 'Someone';

      for (const mentionedUser of mentionedUsers) {
        if (mentionedUser.id === authorUserId) continue; // Don't notify self

        this.eventEmitter.emit('comment.mentioned', {
          commentId,
          tenantId,
          mentionedUserId: mentionedUser.id,
          authorName,
          entity,
          entityId,
        });
      }
    } catch (error) {
      this.logger.error(
        `Failed to process mentions for comment ${commentId}: ${error.message}`,
        error.stack,
      );
    }
  }
}
