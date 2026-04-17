import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

export interface RequiredPermission {
  module: string;
  action: string;
  resource: string;
}

export const Permissions = (...permissions: RequiredPermission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Convenience helper for a single permission.
 * Usage: @Permission('projects', 'read', 'project')
 */
export const Permission = (module: string, action: string, resource: string) =>
  SetMetadata(PERMISSIONS_KEY, [{ module, action, resource }] as RequiredPermission[]);
