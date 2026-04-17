import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { Observable } from 'rxjs';
import { PrismaService } from '@infrastructure/database/prisma.service';

export const IS_PUBLIC_KEY = 'isPublic';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const result = super.canActivate(context);

    // After Passport auth, populate req.tenant from JWT if middleware didn't resolve it
    const handleTenant = async (ctx: ExecutionContext) => {
      const request = ctx.switchToHttp().getRequest();
      if (!request.tenant && request.user?.tenantId) {
        const tenant = await this.prisma.tenant.findUnique({
          where: { id: request.user.tenantId },
          select: { id: true, slug: true, plan: true, status: true },
        });
        if (tenant) {
          request.tenant = tenant;
          request.tenantId = tenant.id;
        }
      }
    };

    if (result instanceof Observable) {
      return result;
    }

    if (result instanceof Promise) {
      return result.then(async (canActivate) => {
        if (canActivate) await handleTenant(context);
        return canActivate;
      });
    }

    if (result) {
      // Synchronous true — still need async tenant resolution
      return handleTenant(context).then(() => true);
    }

    return result;
  }

  handleRequest<TUser = any>(err: any, user: TUser, info: any): TUser {
    if (err || !user) {
      throw err || new UnauthorizedException('Authentication is required to access this resource');
    }
    return user;
  }
}
