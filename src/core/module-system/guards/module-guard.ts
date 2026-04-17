import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRE_MODULE_KEY } from '@common/decorators/require-module.decorator';
import { AuthenticatedRequest } from '@common/interfaces';
import { ModuleRegistryService } from '../services/module-registry.service';

/**
 * Guard that checks if the required module is enabled for the tenant,
 * using the ModuleRegistryService (which caches via Redis).
 *
 * This is the preferred guard for the module system as it leverages
 * the in-memory registry for core module checks and Redis caching
 * for tenant-specific lookups.
 */
@Injectable()
export class ModuleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly moduleRegistry: ModuleRegistryService,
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

    const moduleDefinition = this.moduleRegistry.getModule(requiredModule);

    if (!moduleDefinition) {
      throw new ForbiddenException(
        `Access denied: module "${requiredModule}" is not registered`,
      );
    }

    const isEnabled = await this.moduleRegistry.isModuleEnabled(
      user.tenantId,
      requiredModule,
    );

    if (!isEnabled) {
      throw new ForbiddenException(
        `Access denied: module "${requiredModule}" is not enabled for this tenant`,
      );
    }

    return true;
  }
}
