import { Request } from 'express';

export interface JwtPayload {
  sub: string;
  email: string;
  tenantId: string;
  role: string;
}

export interface RequestUser {
  id: string;
  email: string;
  tenantId: string;
  role: string;
}

export interface RequestTenant {
  id: string;
  slug: string;
  plan: string;
  status: string;
}

export interface AuthenticatedRequest extends Request {
  user: RequestUser;
  tenant?: RequestTenant;
}
