import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import * as crypto from 'crypto';
import { PrismaService } from '@infrastructure/database/prisma.service';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const apiKey = request.headers['x-api-key'] as string;

    if (!apiKey) {
      throw new UnauthorizedException('API key is required in the x-api-key header');
    }

    const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');

    const storedKey = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      include: {
        tenant: {
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    if (!storedKey) {
      throw new UnauthorizedException('Invalid API key');
    }

    if (!storedKey.isActive) {
      throw new UnauthorizedException('API key has been deactivated');
    }

    if (storedKey.expiresAt && storedKey.expiresAt < new Date()) {
      throw new UnauthorizedException('API key has expired');
    }

    if (storedKey.tenant.status !== 'ACTIVE') {
      throw new UnauthorizedException('Tenant account is not active');
    }

    // Update last used timestamp asynchronously (fire-and-forget)
    this.prisma.apiKey
      .update({
        where: { id: storedKey.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {
        // Silently ignore update failures to not block the request
      });

    // Attach tenant and API key info to request
    (request as any).tenantId = storedKey.tenantId;
    (request as any).apiKey = {
      id: storedKey.id,
      name: storedKey.name,
      scopes: storedKey.scopes,
    };

    return true;
  }
}
