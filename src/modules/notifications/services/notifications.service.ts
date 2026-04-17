import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { NotificationChannel as PrismaNotificationChannel } from '@prisma/client';
import { PaginatedResult } from '@common/interfaces';
import { EmailService } from './email.service';
import { CreateNotificationDto, NotificationChannel } from '../dto';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
    private readonly emailService: EmailService,
  ) {}

  private mapChannel(channel?: NotificationChannel): PrismaNotificationChannel {
    switch (channel) {
      case NotificationChannel.EMAIL:
        return PrismaNotificationChannel.EMAIL;
      case NotificationChannel.BOTH:
        return PrismaNotificationChannel.WEBSOCKET;
      default:
        return PrismaNotificationChannel.IN_APP;
    }
  }

  async create(dto: CreateNotificationDto, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const notification = await this.prisma.notification.create({
      data: {
        tenantId,
        userId: dto.userId,
        title: dto.title,
        body: dto.body,
        type: dto.type ?? 'INFO',
        channel: this.mapChannel(dto.channel),
        data: {
          actionUrl: dto.actionUrl,
          entity: dto.entity,
          entityId: dto.entityId,
        },
        read: false,
      },
    });

    this.logger.log(
      `Notification created for user ${dto.userId}: ${dto.title}`,
    );

    return notification;
  }

  async send(dto: CreateNotificationDto, tenantId: string) {
    const notification = await this.create(dto, tenantId);
    const channel = dto.channel ?? NotificationChannel.IN_APP;

    // Emit real-time notification via WebSocket
    if (
      channel === NotificationChannel.IN_APP ||
      channel === NotificationChannel.BOTH
    ) {
      this.eventEmitter.emit('notification.realtime', {
        tenantId,
        userId: dto.userId,
        notification,
      });
    }

    // Send email notification
    if (
      channel === NotificationChannel.EMAIL ||
      channel === NotificationChannel.BOTH
    ) {
      try {
        const user = await this.prisma.user.findUnique({
          where: { id: dto.userId },
          select: { email: true, firstName: true },
        });

        if (user?.email) {
          await this.emailService.send({
            to: user.email,
            subject: dto.title,
            template: 'notification',
            context: {
              title: dto.title,
              body: dto.body,
              actionUrl: dto.actionUrl,
              actionText: 'View Details',
              firstName: user.firstName,
            },
          });
        }
      } catch (error: any) {
        this.logger.error(
          `Failed to send email notification to user ${dto.userId}: ${error.message}`,
          error.stack,
        );
      }
    }

    return notification;
  }

  async markRead(notificationId: string, userId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    return this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { read: true, readAt: new Date() },
    });
  }

  async markAllRead(userId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    return this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true, readAt: new Date() },
    });
  }

  async getUnreadCount(userId: string, tenantId: string): Promise<number> {
    this.prisma.setTenantId(tenantId);

    return this.prisma.notification.count({
      where: { userId, read: false },
    });
  }

  async getUserNotifications(
    userId: string,
    tenantId: string,
    options: { page?: number; perPage?: number; unreadOnly?: boolean } = {},
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const page = options.page ?? 1;
    const perPage = Math.min(options.perPage ?? 20, 100);
    const skip = (page - 1) * perPage;

    const where: any = { userId };
    if (options.unreadOnly) {
      where.read = false;
    }

    const [data, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: perPage,
      }),
      this.prisma.notification.count({ where }),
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

  // Event listeners for automatic notifications
  @OnEvent('task.assigned')
  async handleTaskAssigned(payload: {
    taskId: string;
    userId: string;
    tenantId: string;
    taskTitle: string;
  }) {
    await this.send(
      {
        userId: payload.userId,
        title: 'New task assigned',
        body: `You have been assigned to task "${payload.taskTitle}"`,
        type: 'INFO' as any,
        channel: NotificationChannel.BOTH,
        entity: 'task',
        entityId: payload.taskId,
      },
      payload.tenantId,
    );
  }

  @OnEvent('comment.mentioned')
  async handleCommentMention(payload: {
    commentId: string;
    tenantId: string;
    mentionedUserId: string;
    authorName: string;
    entity: string;
    entityId: string;
  }) {
    await this.send(
      {
        userId: payload.mentionedUserId,
        title: 'You were mentioned in a comment',
        body: `${payload.authorName} mentioned you in a comment`,
        type: 'INFO' as any,
        channel: NotificationChannel.IN_APP,
        entity: payload.entity,
        entityId: payload.entityId,
      },
      payload.tenantId,
    );
  }
}
