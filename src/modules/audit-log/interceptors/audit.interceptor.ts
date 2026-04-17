import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, tap } from 'rxjs';
import { AuditLogService } from '../services/audit-log.service';
import { AuthenticatedRequest } from '@common/interfaces';

export const AUDITED_KEY = 'audited';

export interface AuditedOptions {
  entity: string;
  action?: string;
  /** If provided, this function extracts the entity ID from the request */
  entityIdParam?: string;
  /** Capture the request body as newValues */
  captureBody?: boolean;
}

/**
 * Decorator to mark a controller method as auditable.
 * Usage: @Audited({ entity: 'project', entityIdParam: 'id' })
 */
export const Audited = (options: AuditedOptions) =>
  SetMetadata(AUDITED_KEY, options);

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private static readonly MUTATION_METHODS = new Set([
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
  ]);

  constructor(
    private readonly reflector: Reflector,
    private readonly auditLogService: AuditLogService,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const auditedOptions = this.reflector.get<AuditedOptions | undefined>(
      AUDITED_KEY,
      context.getHandler(),
    );

    // Only audit if the @Audited() decorator is present
    if (!auditedOptions) {
      return next.handle();
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    const method = request.method.toUpperCase();

    // Only audit mutation methods
    if (!AuditInterceptor.MUTATION_METHODS.has(method)) {
      return next.handle();
    }

    const user = request.user;
    if (!user) {
      return next.handle();
    }

    const action = auditedOptions.action ?? this.methodToAction(method);
    const entity = auditedOptions.entity;
    const entityId = auditedOptions.entityIdParam
      ? request.params[auditedOptions.entityIdParam] ?? 'unknown'
      : request.params.id ?? 'unknown';

    const newValues = auditedOptions.captureBody !== false ? request.body : undefined;

    return next.handle().pipe(
      tap({
        next: (responseData) => {
          // Fire and forget - audit logging should not slow down the response
          this.auditLogService
            .log({
              action,
              entity,
              entityId,
              oldValues: null,
              newValues: newValues ?? null,
              userId: user.id,
              tenantId: user.tenantId,
              ipAddress: request.ip,
              userAgent: request.headers['user-agent'],
              metadata: {
                method,
                path: request.path,
                statusCode: context.switchToHttp().getResponse().statusCode,
              },
            })
            .catch(() => {
              // Silently catch - already logged inside auditLogService
            });
        },
        error: () => {
          // Optionally log failed attempts too
          this.auditLogService
            .log({
              action: `${action}_FAILED`,
              entity,
              entityId,
              oldValues: null,
              newValues: newValues ?? null,
              userId: user.id,
              tenantId: user.tenantId,
              ipAddress: request.ip,
              userAgent: request.headers['user-agent'],
              metadata: {
                method,
                path: request.path,
                error: true,
              },
            })
            .catch(() => {
              // Silently catch
            });
        },
      }),
    );
  }

  private methodToAction(method: string): string {
    switch (method) {
      case 'POST':
        return 'CREATE';
      case 'PUT':
      case 'PATCH':
        return 'UPDATE';
      case 'DELETE':
        return 'DELETE';
      default:
        return method;
    }
  }
}
