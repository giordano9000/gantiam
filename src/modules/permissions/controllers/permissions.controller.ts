import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser, CurrentTenant } from '@common/decorators';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { PermissionsService } from '../services/permissions.service';
import {
  CreateRoleDto,
  AssignPermissionsDto,
  CheckPermissionDto,
  UpdateRoleDto,
} from '../dto';

@ApiTags('Permissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Post('roles')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new role' })
  @ApiResponse({ status: 201, description: 'Role created' })
  @ApiResponse({ status: 409, description: 'Role name already exists' })
  async createRole(
    @Body() dto: CreateRoleDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.createRole(dto, tenant.id);
  }

  @Get('roles')
  @ApiOperation({ summary: 'List all roles' })
  @ApiResponse({ status: 200, description: 'List of roles' })
  async listRoles(@CurrentTenant() tenant: RequestTenant) {
    return this.permissionsService.findAllRoles(tenant.id);
  }

  @Get('roles/:id')
  @ApiOperation({ summary: 'Get a role by ID' })
  @ApiResponse({ status: 200, description: 'Role details' })
  @ApiResponse({ status: 404, description: 'Role not found' })
  async getRole(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.findRole(id, tenant.id);
  }

  @Patch('roles/:id')
  @ApiOperation({ summary: 'Update a role' })
  @ApiResponse({ status: 200, description: 'Role updated' })
  @ApiResponse({ status: 404, description: 'Role not found' })
  async updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.updateRole(id, dto, tenant.id);
  }

  @Delete('roles/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a role' })
  @ApiResponse({ status: 200, description: 'Role deleted' })
  @ApiResponse({ status: 404, description: 'Role not found' })
  @ApiResponse({ status: 409, description: 'System role cannot be deleted' })
  async deleteRole(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.deleteRole(id, tenant.id);
  }

  @Post('roles/assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assign permissions to a role' })
  @ApiResponse({ status: 200, description: 'Permissions assigned' })
  async assignPermissions(
    @Body() dto: AssignPermissionsDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.assignPermissions(
      dto.roleId,
      dto.permissions,
      tenant.id,
    );
  }

  @Post('check')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check if a user has a specific permission' })
  @ApiResponse({ status: 200, description: 'Permission check result' })
  async checkPermission(
    @Body() dto: CheckPermissionDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.checkPermission(
      dto.userId,
      dto.module,
      dto.action,
      dto.resource,
      tenant.id,
    );
  }

  @Get('users/:userId')
  @ApiOperation({ summary: 'Get all permissions for a user' })
  @ApiResponse({ status: 200, description: 'User permissions' })
  async getUserPermissions(
    @Param('userId') userId: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.getUserPermissions(userId, tenant.id);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get current user permissions' })
  @ApiResponse({ status: 200, description: 'Current user permissions' })
  async getMyPermissions(
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.permissionsService.getUserPermissions(user.id, tenant.id);
  }

  @Post('seed-defaults')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Seed default roles and permissions' })
  @ApiResponse({ status: 201, description: 'Default roles seeded' })
  async seedDefaults(@CurrentTenant() tenant: RequestTenant) {
    return this.permissionsService.seedDefaultPermissions(tenant.id);
  }
}
