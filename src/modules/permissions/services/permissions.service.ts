import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { CreateRoleDto, PermissionEntryDto, UpdateRoleDto } from '../dto';

export interface PermissionCheck {
  allowed: boolean;
  role: string;
  matchedPermission?: { module: string; action: string; resource: string };
}

@Injectable()
export class PermissionsService {
  private readonly logger = new Logger(PermissionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async createRole(dto: CreateRoleDto, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.role.findFirst({
      where: { name: dto.name, tenantId },
    });

    if (existing) {
      throw new ConflictException(`Role "${dto.name}" already exists`);
    }

    const role = await this.prisma.role.create({
      data: {
        tenantId,
        name: dto.name,
        description: dto.description,
        isSystem: false,
      },
      include: { permissions: { include: { permission: true } } },
    });

    this.eventEmitter.emit('role.created', { roleId: role.id, tenantId });
    this.logger.log(`Role "${dto.name}" created`);
    return role;
  }

  async updateRole(roleId: string, dto: UpdateRoleDto, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const role = await this.prisma.role.findFirst({ where: { id: roleId } });
    if (!role) throw new NotFoundException(`Role ${roleId} not found`);

    if (dto.name && dto.name !== role.name) {
      const duplicate = await this.prisma.role.findFirst({
        where: { name: dto.name, id: { not: roleId }, tenantId },
      });
      if (duplicate) throw new ConflictException(`Role "${dto.name}" already exists`);
    }

    return this.prisma.role.update({
      where: { id: roleId },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
      },
      include: { permissions: { include: { permission: true } } },
    });
  }

  async deleteRole(roleId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const role = await this.prisma.role.findFirst({ where: { id: roleId } });
    if (!role) throw new NotFoundException(`Role ${roleId} not found`);
    if (role.isSystem) throw new ConflictException('System roles cannot be deleted');

    await this.prisma.role.delete({ where: { id: roleId } });
    this.eventEmitter.emit('role.deleted', { roleId, tenantId });
    this.logger.log(`Role ${roleId} deleted`);
    return { success: true };
  }

  async findAllRoles(tenantId: string) {
    this.prisma.setTenantId(tenantId);

    return this.prisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
  }

  async findRole(roleId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const role = await this.prisma.role.findFirst({
      where: { id: roleId },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw new NotFoundException(`Role ${roleId} not found`);
    return role;
  }

  async assignPermissions(
    roleId: string,
    permissions: PermissionEntryDto[],
    tenantId: string,
  ) {
    this.prisma.setTenantId(tenantId);
    await this.findRole(roleId, tenantId);

    for (const perm of permissions) {
      // Find or create the permission record
      let permission = await this.prisma.permission.findFirst({
        where: { module: perm.module, action: perm.action, resource: perm.resource },
      });

      if (!permission) {
        permission = await this.prisma.permission.create({
          data: {
            module: perm.module,
            action: perm.action,
            resource: perm.resource,
          },
        });
      }

      // Link to role if not already linked
      const existing = await this.prisma.rolePermission.findFirst({
        where: { roleId, permissionId: permission.id },
      });

      if (!existing) {
        await this.prisma.rolePermission.create({
          data: { roleId, permissionId: permission.id },
        });
      }
    }

    this.eventEmitter.emit('role.permissionsUpdated', {
      roleId,
      tenantId,
      permissions,
    });

    this.logger.log(`Permissions updated for role ${roleId}`);
    return this.findRole(roleId, tenantId);
  }

  async checkPermission(
    userId: string,
    module: string,
    action: string,
    resource: string,
    tenantId: string,
  ): Promise<PermissionCheck> {
    // Get user's role in this tenant via TenantUser
    const tenantUser = await this.prisma.tenantUser.findFirst({
      where: { userId, tenantId, status: 'ACTIVE' },
      include: {
        role: {
          include: {
            permissions: { include: { permission: true } },
          },
        },
      },
    });

    if (!tenantUser) {
      return { allowed: false, role: 'unknown' };
    }

    const roleName = tenantUser.role.name;

    // Owner has all permissions
    if (tenantUser.isOwner || roleName === 'admin') {
      return {
        allowed: true,
        role: roleName,
        matchedPermission: { module: '*', action: '*', resource: '*' },
      };
    }

    const rolePermissions = tenantUser.role.permissions.map((rp) => rp.permission);

    const matched = rolePermissions.find((p) => {
      const moduleMatch = p.module === '*' || p.module === module;
      const actionMatch = p.action === '*' || p.action === action;
      const resourceMatch = p.resource === '*' || p.resource === resource;
      return moduleMatch && actionMatch && resourceMatch;
    });

    return {
      allowed: !!matched,
      role: roleName,
      matchedPermission: matched
        ? { module: matched.module, action: matched.action, resource: matched.resource }
        : undefined,
    };
  }

  async getUserPermissions(userId: string, tenantId: string) {
    const tenantUser = await this.prisma.tenantUser.findFirst({
      where: { userId, tenantId, status: 'ACTIVE' },
      include: {
        role: {
          include: {
            permissions: { include: { permission: true } },
          },
        },
      },
    });

    if (!tenantUser) {
      throw new NotFoundException(`User ${userId} not found in this tenant`);
    }

    const roleName = tenantUser.role.name;
    const isAdmin = tenantUser.isOwner || roleName === 'admin';

    if (isAdmin) {
      return {
        role: roleName,
        permissions: [{ module: '*', action: '*', resource: '*' }],
        isAdmin: true,
      };
    }

    const permissions = tenantUser.role.permissions.map((rp) => ({
      module: rp.permission.module,
      action: rp.permission.action,
      resource: rp.permission.resource,
    }));

    return { role: roleName, permissions, isAdmin: false };
  }

  async seedDefaultPermissions(tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const modules = [
      'projects', 'tasks', 'timesheets', 'teams', 'clients', 'resources',
      'billing', 'notifications', 'audit-log', 'files', 'comments',
      'dashboard', 'workflow', 'tags', 'calendar', 'permissions',
    ];
    const actions = ['create', 'read', 'update', 'delete'];

    // Ensure all permissions exist
    for (const mod of modules) {
      for (const action of actions) {
        await this.prisma.permission.upsert({
          where: { module_action_resource: { module: mod, action, resource: mod } },
          update: {},
          create: { module: mod, action, resource: mod },
        });
      }
    }

    this.logger.log(`Default permissions seeded for tenant ${tenantId}`);
    return { success: true, permissionsCreated: modules.length * actions.length };
  }
}
