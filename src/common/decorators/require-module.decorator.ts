import { SetMetadata } from '@nestjs/common';

export const REQUIRE_MODULE_KEY = 'require_module';

/**
 * Marks an endpoint as requiring a specific module to be enabled for the tenant.
 * The module-enabled guard will check TenantModule to verify the module is active.
 *
 * Usage: @RequireModule('invoicing')
 */
export const RequireModule = (moduleSlug: string) =>
  SetMetadata(REQUIRE_MODULE_KEY, moduleSlug);
