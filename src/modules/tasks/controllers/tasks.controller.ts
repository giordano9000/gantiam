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
  ApiBody,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { CurrentTenant } from '@common/decorators/current-tenant.decorator';
import { RequireModule } from '@common/decorators/require-module.decorator';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { TasksService } from '../services/tasks.service';
import { CreateTaskDto, UpdateTaskDto, QueryTaskDto, TaskStatus } from '../dto';

@ApiTags('Tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@RequireModule('projects')
@Controller()
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  // =============================================
  // Cross-project task routes: /tasks
  // =============================================

  @Post('tasks')
  @ApiOperation({ summary: 'Create a new task' })
  @ApiResponse({ status: 201, description: 'Task created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 404, description: 'Project or parent task not found' })
  async create(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateTaskDto,
  ) {
    return this.tasksService.create(tenant.id, user.id, dto);
  }

  @Get('tasks')
  @ApiOperation({ summary: 'List tasks across all projects with filtering' })
  @ApiResponse({ status: 200, description: 'Paginated list of tasks' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query() query: QueryTaskDto,
  ) {
    return this.tasksService.findAll(tenant.id, query);
  }

  @Get('tasks/:id')
  @ApiOperation({ summary: 'Get a task by ID' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Task details with subtasks and dependencies' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async findOne(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasksService.findOne(tenant.id, id);
  }

  @Put('tasks/:id')
  @ApiOperation({ summary: 'Update a task' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Task updated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid status transition' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async update(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.update(tenant.id, id, user.id, dto);
  }

  @Delete('tasks/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft delete a task' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Task deleted successfully' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async delete(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasksService.delete(tenant.id, id, user.id);
  }

  // =============================================
  // Task assignment routes
  // =============================================

  @Post('tasks/:id/assignees/:userId')
  @ApiOperation({ summary: 'Assign a user to a task' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Task ID' })
  @ApiParam({ name: 'userId', type: 'string', format: 'uuid', description: 'User ID to assign' })
  @ApiResponse({ status: 201, description: 'User assigned successfully' })
  @ApiResponse({ status: 400, description: 'User already assigned' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async assignUser(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.tasksService.assignUser(tenant.id, id, userId, user.id);
  }

  @Delete('tasks/:id/assignees/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a user from a task' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Task ID' })
  @ApiParam({ name: 'userId', type: 'string', format: 'uuid', description: 'User ID to remove' })
  @ApiResponse({ status: 200, description: 'User removed successfully' })
  @ApiResponse({ status: 404, description: 'Task or assignment not found' })
  async unassignUser(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.tasksService.unassignUser(tenant.id, id, userId, user.id);
  }

  // =============================================
  // Task dependency routes
  // =============================================

  @Post('tasks/:id/dependencies/:dependencyId')
  @ApiOperation({ summary: 'Add a dependency to a task' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Task ID' })
  @ApiParam({ name: 'dependencyId', type: 'string', format: 'uuid', description: 'Dependency task ID' })
  @ApiResponse({ status: 201, description: 'Dependency added successfully' })
  @ApiResponse({ status: 400, description: 'Circular dependency or already exists' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async addDependency(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dependencyId', ParseUUIDPipe) dependencyId: string,
  ) {
    return this.tasksService.addDependency(tenant.id, id, dependencyId);
  }

  @Delete('tasks/:id/dependencies/:dependencyId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a dependency from a task' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Task ID' })
  @ApiParam({ name: 'dependencyId', type: 'string', format: 'uuid', description: 'Dependency task ID' })
  @ApiResponse({ status: 200, description: 'Dependency removed successfully' })
  @ApiResponse({ status: 404, description: 'Dependency not found' })
  async removeDependency(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dependencyId', ParseUUIDPipe) dependencyId: string,
  ) {
    return this.tasksService.removeDependency(tenant.id, id, dependencyId);
  }

  // =============================================
  // Status management
  // =============================================

  @Patch('tasks/:id/status')
  @ApiOperation({ summary: 'Move task to a new status (validates workflow transitions)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiBody({ schema: { properties: { status: { type: 'string', enum: Object.values(TaskStatus) } } } })
  @ApiResponse({ status: 200, description: 'Task status updated' })
  @ApiResponse({ status: 400, description: 'Invalid status transition' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async moveStatus(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: TaskStatus,
  ) {
    return this.tasksService.moveStatus(tenant.id, id, status, user.id);
  }

  @Patch('tasks/bulk-status')
  @ApiOperation({ summary: 'Bulk update task statuses' })
  @ApiBody({
    schema: {
      properties: {
        taskIds: { type: 'array', items: { type: 'string' } },
        status: { type: 'string', enum: Object.values(TaskStatus) },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Tasks updated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid status transitions' })
  async bulkStatusUpdate(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Body('taskIds') taskIds: string[],
    @Body('status') status: TaskStatus,
  ) {
    return this.tasksService.bulkStatusUpdate(tenant.id, taskIds, status, user.id);
  }

  // =============================================
  // Task tree
  // =============================================

  @Get('tasks/:id/tree')
  @ApiOperation({ summary: 'Get task tree with subtasks (nested)' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Task tree with nested subtasks' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async getTaskTree(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tasksService.getTaskTree(tenant.id, id);
  }

  // =============================================
  // Project-scoped task routes: /projects/:projectId/tasks
  // =============================================

  @Get('projects/:projectId/tasks')
  @ApiOperation({ summary: 'List tasks for a specific project' })
  @ApiParam({ name: 'projectId', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Paginated list of project tasks' })
  async findByProject(
    @CurrentTenant() tenant: RequestTenant,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: QueryTaskDto,
  ) {
    return this.tasksService.findAll(tenant.id, { ...query, projectId });
  }
}
