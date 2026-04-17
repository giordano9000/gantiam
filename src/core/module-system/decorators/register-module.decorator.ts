import { Logger } from '@nestjs/common';
import { ModuleDefinition } from '../interfaces/module-definition.interface';
import { ModuleRegistryService } from '../services/module-registry.service';

/**
 * Class decorator that registers a NestJS module with the module registry on initialization.
 *
 * The decorated class must inject ModuleRegistryService. The decorator hooks into
 * onModuleInit (preserving any existing implementation) to call registry.register().
 *
 * Usage:
 * ```ts
 * @RegisterModule({
 *   slug: 'invoicing',
 *   name: 'Invoicing',
 *   description: 'Invoice management module',
 *   version: '1.0.0',
 *   isCore: false,
 *   dependencies: ['project-management'],
 *   routes: [],
 *   permissions: [],
 * })
 * @Module({ ... })
 * export class InvoicingModule {}
 * ```
 */
export function RegisterModule(definition: ModuleDefinition) {
  const logger = new Logger('RegisterModule');

  return function <T extends new (...args: unknown[]) => object>(target: T) {
    const originalOnModuleInit = target.prototype.onModuleInit;

    target.prototype.onModuleInit = async function () {
      // Attempt to find the ModuleRegistryService from injected dependencies
      const registry: ModuleRegistryService | undefined =
        this.moduleRegistryService ||
        this.moduleRegistry;

      if (registry && typeof registry.register === 'function') {
        registry.register(definition);
      } else {
        logger.warn(
          `Module "${definition.slug}": ModuleRegistryService not found. ` +
          `Inject it as "moduleRegistryService" or "moduleRegistry" in the module class.`,
        );
      }

      // Call the original onModuleInit if it exists
      if (typeof originalOnModuleInit === 'function') {
        await originalOnModuleInit.call(this);
      }
    };

    return target;
  };
}
