import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedRequest, RequestTenant } from '@common/interfaces';

export const CurrentTenant = createParamDecorator(
  (data: keyof RequestTenant | undefined, ctx: ExecutionContext): RequestTenant | string => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const tenant = request.tenant;

    if (!tenant) {
      return undefined as unknown as RequestTenant;
    }

    return data ? tenant[data] : tenant;
  },
);
