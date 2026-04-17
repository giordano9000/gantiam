import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRE_MODULE_KEY } from '@common/decorators/require-module.decorator';
import { AuthenticatedRequest } from '@common/interfaces';
import { PrismaService } from '@infrastructure/database/prisma.service';

@Injectable()
export class ModuleEnabledGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredModule = this.reflector.getAllAndOverride<string>(
      REQUIRE_MODULE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredModule) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user || !user.tenantId) {
      throw new ForbiddenException('Access denied: tenant context required');
    }

    const tenantModule = await this.prisma.tenantModule.findFirst({
      where: {
        tenantId: user.tenantId,
        module: {
          slug: requiredModule,
        },
        enabled: true,
      },
      include: {
        module: true,
      },
    });

    if (!tenantModule) {
      throw new ForbiddenException(
        `Access denied: module "${requiredModule}" is not enabled for this tenant`,
      );
    }

    return true;
  }
}
