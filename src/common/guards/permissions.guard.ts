import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMISSIONS_KEY,
  RequiredPermission,
} from '@common/decorators/permissions.decorator';
import { AuthenticatedRequest } from '@common/interfaces';
import { PrismaService } from '@infrastructure/database/prisma.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<
      RequiredPermission[]
    >(PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user || !user.id || !user.tenantId) {
      throw new ForbiddenException('Access denied: user not authenticated');
    }

    const tenantUser = await this.prisma.tenantUser.findUnique({
      where: {
        tenantId_userId: {
          tenantId: user.tenantId,
          userId: user.id,
        },
      },
      include: {
        role: {
          include: {
            permissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    if (!tenantUser) {
      throw new ForbiddenException('Access denied: user not a member of this tenant');
    }

    const userPermissions = tenantUser.role.permissions.map(
      (rp) => rp.permission,
    );

    const hasAllPermissions = requiredPermissions.every((required) =>
      userPermissions.some(
        (p) =>
          p.module === required.module &&
          p.action === required.action &&
          p.resource === required.resource,
      ),
    );

    if (!hasAllPermissions) {
      throw new ForbiddenException(
        'Access denied: insufficient permissions',
      );
    }

    return true;
  }
}
