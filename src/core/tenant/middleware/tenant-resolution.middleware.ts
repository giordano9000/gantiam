import {
  Injectable,
  NestMiddleware,
  BadRequestException,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '@infrastructure/database/prisma.service';

/**
 * Middleware that resolves the tenant context for each request.
 *
 * Resolution order:
 * 1. `x-tenant-id` header (explicit override)
 * 2. Subdomain extracted from the Host header
 * 3. JWT token payload (attached by Passport after authentication)
 *
 * The resolved tenantId is attached to `req.tenantId`.
 */
@Injectable()
export class TenantResolutionMiddleware implements NestMiddleware {
  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, _res: Response, next: NextFunction) {
    let tenantId: string | undefined;

    // Strategy 1: Explicit header
    const headerTenantId = req.headers['x-tenant-id'] as string;
    if (headerTenantId) {
      tenantId = headerTenantId;
    }

    // Strategy 2: Subdomain resolution
    if (!tenantId) {
      const host = req.headers['host'];
      if (host) {
        const subdomain = this.extractSubdomain(host);
        if (subdomain) {
          const tenant = await this.prisma.tenant.findUnique({
            where: { slug: subdomain },
            select: { id: true, status: true, deletedAt: true },
          });

          if (tenant && !tenant.deletedAt && tenant.status === 'ACTIVE') {
            tenantId = tenant.id;
          }
        }
      }
    }

    // Strategy 3: JWT payload (already decoded and attached by Passport middleware)
    if (!tenantId && (req as any).user?.tenantId) {
      tenantId = (req as any).user.tenantId;
    }

    // Validate the resolved tenant exists and is active
    if (tenantId) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, slug: true, plan: true, status: true, deletedAt: true },
      });

      if (!tenant || tenant.deletedAt) {
        throw new BadRequestException('Tenant not found');
      }

      if (tenant.status !== 'ACTIVE' && tenant.status !== 'TRIAL') {
        throw new BadRequestException('Tenant account is not active');
      }

      (req as any).tenantId = tenantId;
      (req as any).tenant = {
        id: tenant.id,
        slug: tenant.slug,
        plan: tenant.plan,
        status: tenant.status,
      };
    }

    next();
  }

  private extractSubdomain(host: string): string | null {
    // Remove port if present
    const hostname = host.split(':')[0];
    const parts = hostname.split('.');

    // Must have at least 3 parts (subdomain.domain.tld) to have a subdomain.
    // Ignore common non-tenant subdomains like www, api, app.
    if (parts.length >= 3) {
      const subdomain = parts[0];
      const ignored = ['www', 'api', 'app', 'mail', 'admin', 'localhost'];
      if (!ignored.includes(subdomain)) {
        return subdomain;
      }
    }

    return null;
  }
}
