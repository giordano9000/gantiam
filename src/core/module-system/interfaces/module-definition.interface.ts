export interface ModulePermissionDefinition {
  module: string;
  action: string;
  resource: string;
  description?: string;
}

export interface ModuleRouteDefinition {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  description?: string;
}

export interface ModuleDefinition {
  /** Unique slug identifier for the module (e.g., 'project-management', 'invoicing') */
  slug: string;

  /** Human-readable name */
  name: string;

  /** Module description */
  description: string;

  /** Semver version string */
  version: string;

  /** Core modules are always enabled and cannot be disabled */
  isCore: boolean;

  /** Slugs of other modules this module depends on */
  dependencies: string[];

  /** Routes exposed by this module */
  routes: ModuleRouteDefinition[];

  /** Permissions defined by this module */
  permissions: ModulePermissionDefinition[];
}
