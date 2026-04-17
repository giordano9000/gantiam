import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiBody,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentTenant } from '@common/decorators/current-tenant.decorator';
import { RequireModule } from '@common/decorators/require-module.decorator';
import { RequestTenant } from '@common/interfaces';
import { ResourcesService } from '../services/resources.service';
import { CreateResourceDto, UpdateResourceDto, AllocateResourceDto } from '../dto';

@ApiTags('Resources')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@RequireModule('projects')
@Controller('resources')
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a resource profile for a user' })
  @ApiResponse({ status: 201, description: 'Resource profile created successfully' })
  @ApiResponse({ status: 409, description: 'Resource profile already exists for this user' })
  async create(
    @CurrentTenant() tenant: RequestTenant,
    @Body() dto: CreateResourceDto,
  ) {
    return this.resourcesService.create(tenant.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List all resources with optional department filter' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'perPage', required: false, type: Number, example: 20 })
  @ApiQuery({ name: 'department', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Paginated list of resources' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query('page') page?: number,
    @Query('perPage') perPage?: number,
    @Query('department') department?: string,
  ) {
    return this.resourcesService.findAll(tenant.id, page, perPage, department);
  }

  @Get('utilization')
  @ApiOperation({ summary: 'Get resource utilization report across all resources' })
  @ApiQuery({ name: 'startDate', required: true, type: String, example: '2024-01-01' })
  @ApiQuery({ name: 'endDate', required: true, type: String, example: '2024-03-31' })
  @ApiResponse({ status: 200, description: 'Utilization report with per-resource breakdown' })
  async getUtilization(
    @CurrentTenant() tenant: RequestTenant,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.resourcesService.getUtilization(tenant.id, startDate, endDate);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a resource by ID' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Resource details with allocations' })
  @ApiResponse({ status: 404, description: 'Resource not found' })
  async findOne(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.resourcesService.findOne(tenant.id, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a resource profile' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Resource updated successfully' })
  @ApiResponse({ status: 404, description: 'Resource not found' })
  async update(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateResourceDto,
  ) {
    return this.resourcesService.update(tenant.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a resource profile' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Resource deleted successfully' })
  @ApiResponse({ status: 404, description: 'Resource not found' })
  @ApiResponse({ status: 409, description: 'Resource has active allocations' })
  async delete(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.resourcesService.delete(tenant.id, id);
  }

  // =============================================
  // Allocation management
  // =============================================

  @Post(':id/allocations')
  @ApiOperation({ summary: 'Allocate a resource to a project' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Resource ID' })
  @ApiResponse({ status: 201, description: 'Resource allocated successfully' })
  @ApiResponse({ status: 400, description: 'Allocation exceeds capacity or invalid dates' })
  @ApiResponse({ status: 404, description: 'Resource or project not found' })
  async allocate(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AllocateResourceDto,
  ) {
    return this.resourcesService.allocate(tenant.id, id, dto);
  }

  @Delete(':id/allocations/:allocationId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove an allocation from a resource' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Resource ID' })
  @ApiParam({ name: 'allocationId', type: 'string', format: 'uuid', description: 'Allocation ID' })
  @ApiResponse({ status: 200, description: 'Allocation removed successfully' })
  @ApiResponse({ status: 404, description: 'Resource or allocation not found' })
  async deallocate(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('allocationId', ParseUUIDPipe) allocationId: string,
  ) {
    return this.resourcesService.deallocate(tenant.id, id, allocationId);
  }

  // =============================================
  // Availability
  // =============================================

  @Get(':id/availability')
  @ApiOperation({ summary: 'Get availability for a resource within a date range' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiQuery({ name: 'startDate', required: true, type: String })
  @ApiQuery({ name: 'endDate', required: true, type: String })
  @ApiResponse({ status: 200, description: 'Resource availability details' })
  @ApiResponse({ status: 404, description: 'Resource not found' })
  async getAvailability(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.resourcesService.getAvailability(tenant.id, id, startDate, endDate);
  }

  @Patch(':id/availability')
  @ApiOperation({ summary: 'Set weekly availability (capacity) for a resource' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiBody({ schema: { properties: { weeklyCapacity: { type: 'number', example: 40 } } } })
  @ApiResponse({ status: 200, description: 'Availability updated successfully' })
  @ApiResponse({ status: 404, description: 'Resource not found' })
  async setAvailability(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('weeklyCapacity') weeklyCapacity: number,
  ) {
    return this.resourcesService.setAvailability(tenant.id, id, weeklyCapacity);
  }
}
