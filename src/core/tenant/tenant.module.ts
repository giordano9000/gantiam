import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { TenantController } from './controllers/tenant.controller';
import { TenantService } from './services/tenant.service';
import { TenantResolutionMiddleware } from './middleware/tenant-resolution.middleware';
import { TenantScopeInterceptor } from './interceptors/tenant-scope.interceptor';

@Global()
@Module({
  controllers: [TenantController],
  providers: [TenantService, TenantScopeInterceptor],
  exports: [TenantService, TenantScopeInterceptor],
})
export class TenantModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantResolutionMiddleware).forRoutes('*');
  }
}
