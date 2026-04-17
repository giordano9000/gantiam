import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { TenantService } from '../services/tenant.service';
import { CreateTenantDto, UpdateTenantDto } from '../dto';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { RolesGuard } from '@core/auth/guards/roles.guard';
import { Roles } from '@core/auth/decorators/roles.decorator';
import { CurrentUser } from '@core/auth/decorators/current-user.decorator';

@ApiTags('Tenants')
@ApiBearerAuth()
@Controller('tenants')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @Post()
  @Roles('admin')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new tenant' })
  @ApiBody({ type: CreateTenantDto })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Tenant created successfully.' })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Tenant slug already exists.' })
  async create(@Body() dto: CreateTenantDto) {
    return this.tenantService.create(dto);
  }

  @Get()
  @Roles('admin')
  @ApiOperation({ summary: 'List all tenants (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiResponse({ status: HttpStatus.OK, description: 'Returns paginated list of tenants.' })
  async findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: string,
  ) {
    return this.tenantService.listTenants({ page, limit, status });
  }

  @Get(':id')
  @Roles('admin')
  @ApiOperation({ summary: 'Get a tenant by ID' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: HttpStatus.OK, description: 'Returns the tenant.' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Tenant not found.' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantService.findById(id);
  }

  @Patch(':id')
  @Roles('admin')
  @ApiOperation({ summary: 'Update a tenant' })
  @ApiParam({ name: 'id', type: String })
  @ApiBody({ type: UpdateTenantDto })
  @ApiResponse({ status: HttpStatus.OK, description: 'Tenant updated successfully.' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Tenant not found.' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenantService.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a tenant' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: HttpStatus.OK, description: 'Tenant deleted successfully.' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Tenant not found.' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantService.softDelete(id);
  }

  @Post(':id/modules/:moduleSlug/enable')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Enable a module for a tenant' })
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'moduleSlug', type: String })
  @ApiResponse({ status: HttpStatus.OK, description: 'Module enabled.' })
  async enableModule(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('moduleSlug') moduleSlug: string,
  ) {
    return this.tenantService.enableModule(id, moduleSlug);
  }

  @Post(':id/modules/:moduleSlug/disable')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disable a module for a tenant' })
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'moduleSlug', type: String })
  @ApiResponse({ status: HttpStatus.OK, description: 'Module disabled.' })
  async disableModule(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('moduleSlug') moduleSlug: string,
  ) {
    return this.tenantService.disableModule(id, moduleSlug);
  }

  @Patch(':id/settings')
  @Roles('admin')
  @ApiOperation({ summary: 'Update tenant settings (merge)' })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: HttpStatus.OK, description: 'Settings updated.' })
  async updateSettings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() settings: Record<string, any>,
  ) {
    return this.tenantService.updateSettings(id, settings);
  }

  @Post('onboard')
  @Roles('admin')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Onboard a new tenant with full seed data' })
  @ApiBody({ type: CreateTenantDto })
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Tenant onboarded successfully.' })
  async onboard(
    @Body() dto: CreateTenantDto,
    @CurrentUser('userId') userId: string,
  ) {
    return this.tenantService.onboardTenant(dto, userId);
  }
}
