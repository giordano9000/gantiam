import {
  Controller,
  Get,
  Post,
  Put,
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
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { CurrentTenant } from '@common/decorators/current-tenant.decorator';
import { RequireModule } from '@common/decorators/require-module.decorator';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { ProjectsService } from '../services/projects.service';
import { CreateProjectDto, UpdateProjectDto, QueryProjectDto } from '../dto';

@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@RequireModule('projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new project' })
  @ApiResponse({ status: 201, description: 'Project created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 409, description: 'Project code already exists' })
  async create(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateProjectDto,
  ) {
    return this.projectsService.create(tenant.id, user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List projects with pagination and filtering' })
  @ApiResponse({ status: 200, description: 'Paginated list of projects' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query() query: QueryProjectDto,
  ) {
    return this.projectsService.findAll(tenant.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a project by ID' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Project details' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  async findOne(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projectsService.findOne(tenant.id, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a project' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Project updated successfully' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  @ApiResponse({ status: 409, description: 'Project code already exists' })
  async update(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projectsService.update(tenant.id, id, user.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft delete a project' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Project deleted successfully' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  async delete(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projectsService.delete(tenant.id, id, user.id);
  }

  @Post(':id/teams/:teamId')
  @ApiOperation({ summary: 'Assign a team to a project' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Project ID' })
  @ApiParam({ name: 'teamId', type: 'string', format: 'uuid', description: 'Team ID' })
  @ApiResponse({ status: 201, description: 'Team assigned successfully' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  @ApiResponse({ status: 409, description: 'Team already assigned' })
  async assignTeam(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('teamId', ParseUUIDPipe) teamId: string,
  ) {
    return this.projectsService.assignTeam(tenant.id, id, teamId, user.id);
  }

  @Delete(':id/teams/:teamId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a team from a project' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Project ID' })
  @ApiParam({ name: 'teamId', type: 'string', format: 'uuid', description: 'Team ID' })
  @ApiResponse({ status: 200, description: 'Team removed successfully' })
  @ApiResponse({ status: 404, description: 'Project or team assignment not found' })
  async removeTeam(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('teamId', ParseUUIDPipe) teamId: string,
  ) {
    return this.projectsService.removeTeam(tenant.id, id, teamId, user.id);
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Get project statistics' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Project statistics' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  async getStats(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projectsService.getProjectStats(tenant.id, id);
  }
}
