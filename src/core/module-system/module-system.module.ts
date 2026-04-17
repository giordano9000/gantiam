import { Global, Module } from '@nestjs/common';
import { ModuleRegistryService } from './services/module-registry.service';
import { ModuleGuard } from './guards/module-guard';

@Global()
@Module({
  providers: [ModuleRegistryService, ModuleGuard],
  exports: [ModuleRegistryService, ModuleGuard],
})
export class ModuleSystemModule {}
