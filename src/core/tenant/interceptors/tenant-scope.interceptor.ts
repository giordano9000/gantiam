import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  BadRequestException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { Request } from 'express';

/**
 * Interceptor that automatically injects the resolved tenantId into the
 * request body and query parameters for downstream service calls.
 *
 * This ensures all tenant-scoped operations use the correct tenantId
 * without requiring every controller/service method to manually extract it.
 */
@Injectable()
export class TenantScopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>();

    // Resolve tenantId from multiple sources (in priority order)
    const tenantId =
      (request as any).tenantId ||
      (request as any).user?.tenantId;

    if (!tenantId) {
      throw new BadRequestException(
        'Tenant context could not be resolved. Provide x-tenant-id header or authenticate.',
      );
    }

    // Inject tenantId into the request body if it is an object
    if (request.body && typeof request.body === 'object' && !Array.isArray(request.body)) {
      request.body.tenantId = tenantId;
    }

    // Inject tenantId into query params
    if (request.query) {
      (request.query as any).tenantId = tenantId;
    }

    // Ensure it is available on the request object for direct access
    (request as any).tenantId = tenantId;

    return next.handle();
  }
}
