import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

interface AuthenticatedSocket extends Socket {
  data: {
    userId: string;
    tenantId: string;
    email: string;
    role: string;
  };
}

@WebSocketGateway({
  namespace: '/notifications',
  cors: {
    origin: '*',
    credentials: true,
  },
})
export class NotificationsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  afterInit(): void {
    this.logger.log('Notifications WebSocket gateway initialized');
  }

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token) {
        throw new UnauthorizedException('No authentication token provided');
      }

      const payload = this.jwtService.verify(token, {
        secret: this.configService.get<string>('jwt.accessSecret'),
      });

      client.data = {
        userId: payload.sub,
        tenantId: payload.tenantId,
        email: payload.email,
        role: payload.role,
      };

      // Join tenant+user specific room for targeted notifications
      const room = this.getRoomName(payload.tenantId, payload.sub);
      await client.join(room);

      // Also join tenant-wide room for broadcast notifications
      const tenantRoom = `tenant:${payload.tenantId}`;
      await client.join(tenantRoom);

      this.logger.log(
        `Client connected: ${client.id} (user: ${payload.sub}, tenant: ${payload.tenantId})`,
      );
    } catch (error) {
      this.logger.warn(
        `Client connection rejected: ${client.id} - ${error.message}`,
      );
      client.emit('error', { message: 'Authentication failed' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: AuthenticatedSocket): void {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: AuthenticatedSocket): void {
    client.emit('pong', { timestamp: Date.now() });
  }

  @SubscribeMessage('markRead')
  handleMarkRead(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { notificationId: string },
  ): void {
    // Acknowledge receipt; actual DB update is handled by the REST endpoint
    client.emit('readConfirmed', { notificationId: data.notificationId });
  }

  /**
   * Emit a real-time notification to a specific user.
   */
  @OnEvent('notification.realtime')
  handleRealtimeNotification(payload: {
    tenantId: string;
    userId: string;
    notification: Record<string, unknown>;
  }): void {
    const room = this.getRoomName(payload.tenantId, payload.userId);
    this.server.to(room).emit('notification', payload.notification);

    this.logger.debug(
      `Real-time notification emitted to room ${room}`,
    );
  }

  /**
   * Broadcast a notification to all users in a tenant.
   */
  emitToTenant(tenantId: string, event: string, data: unknown): void {
    const tenantRoom = `tenant:${tenantId}`;
    this.server.to(tenantRoom).emit(event, data);
  }

  /**
   * Emit a notification to a specific user.
   */
  emitToUser(tenantId: string, userId: string, event: string, data: unknown): void {
    const room = this.getRoomName(tenantId, userId);
    this.server.to(room).emit(event, data);
  }

  private getRoomName(tenantId: string, userId: string): string {
    return `tenant:${tenantId}:user:${userId}`;
  }

  private extractToken(client: Socket): string | null {
    // Check auth header
    const authHeader = client.handshake.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // Check query parameter
    const token = client.handshake.query.token;
    if (typeof token === 'string') {
      return token;
    }

    // Check auth object
    if (client.handshake.auth?.token) {
      return client.handshake.auth.token;
    }

    return null;
  }
}
