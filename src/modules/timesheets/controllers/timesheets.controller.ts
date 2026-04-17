import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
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
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { CurrentTenant } from '@common/decorators/current-tenant.decorator';
import { RequireModule } from '@common/decorators/require-module.decorator';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { TimesheetsService } from '../services/timesheets.service';
import { CreateTimesheetDto, UpdateTimesheetDto, QueryTimesheetDto } from '../dto';

@ApiTags('Timesheets')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@RequireModule('projects')
@Controller('timesheets')
export class TimesheetsController {
  constructor(private readonly timesheetsService: TimesheetsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new time entry' })
  @ApiResponse({ status: 201, description: 'Time entry created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 404, description: 'Project or task not found' })
  async create(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateTimesheetDto,
  ) {
    return this.timesheetsService.create(tenant.id, user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List time entries with filtering and pagination' })
  @ApiResponse({ status: 200, description: 'Paginated list of time entries' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query() query: QueryTimesheetDto,
  ) {
    return this.timesheetsService.findAll(tenant.id, query);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get time summary (total hours, billable, by project)' })
  @ApiQuery({ name: 'startDate', required: true, type: 'string', example: '2024-01-01' })
  @ApiQuery({ name: 'endDate', required: true, type: 'string', example: '2024-01-31' })
  @ApiQuery({ name: 'userId', required: false, type: 'string' })
  @ApiQuery({ name: 'projectId', required: false, type: 'string' })
  @ApiResponse({ status: 200, description: 'Time summary data' })
  async getSummary(
    @CurrentTenant() tenant: RequestTenant,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('userId') userId?: string,
    @Query('projectId') projectId?: string,
  ) {
    return this.timesheetsService.getSummary(
      tenant.id,
      startDate,
      endDate,
      userId,
      projectId,
    );
  }

  @Get('by-date-range')
  @ApiOperation({ summary: 'Get time entries by date range' })
  @ApiQuery({ name: 'startDate', required: true, type: 'string' })
  @ApiQuery({ name: 'endDate', required: true, type: 'string' })
  @ApiQuery({ name: 'userId', required: false, type: 'string' })
  @ApiResponse({ status: 200, description: 'Time entries within date range' })
  async getByDateRange(
    @CurrentTenant() tenant: RequestTenant,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('userId') userId?: string,
  ) {
    return this.timesheetsService.getByDateRange(
      tenant.id,
      startDate,
      endDate,
      userId,
    );
  }

  @Get('by-project/:projectId')
  @ApiOperation({ summary: 'Get all time entries for a project' })
  @ApiParam({ name: 'projectId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Time entries for the project' })
  async getByProject(
    @CurrentTenant() tenant: RequestTenant,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ) {
    return this.timesheetsService.getByProject(tenant.id, projectId);
  }

  @Get('by-user/:userId')
  @ApiOperation({ summary: 'Get all time entries for a user' })
  @ApiParam({ name: 'userId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Time entries for the user' })
  async getByUser(
    @CurrentTenant() tenant: RequestTenant,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.timesheetsService.getByUser(tenant.id, userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a time entry by ID' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Time entry details' })
  @ApiResponse({ status: 404, description: 'Time entry not found' })
  async findOne(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.timesheetsService.findOne(tenant.id, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a time entry' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Time entry updated successfully' })
  @ApiResponse({ status: 403, description: 'Cannot modify approved entry or not the owner' })
  @ApiResponse({ status: 404, description: 'Time entry not found' })
  async update(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTimesheetDto,
  ) {
    return this.timesheetsService.update(tenant.id, id, user.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a time entry' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Time entry deleted successfully' })
  @ApiResponse({ status: 403, description: 'Cannot delete approved entry' })
  @ApiResponse({ status: 404, description: 'Time entry not found' })
  async delete(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.timesheetsService.delete(tenant.id, id, user.id);
  }

  @Patch(':id/approve')
  @ApiOperation({ summary: 'Approve a time entry' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Time entry approved successfully' })
  @ApiResponse({ status: 400, description: 'Time entry is already approved' })
  @ApiResponse({ status: 404, description: 'Time entry not found' })
  async approve(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.timesheetsService.approve(tenant.id, id, user.id);
  }
}
