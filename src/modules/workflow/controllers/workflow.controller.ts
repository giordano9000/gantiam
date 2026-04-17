import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentTenant } from '@common/decorators';
import { RequestTenant } from '@common/interfaces';
import { WorkflowService } from '../services/workflow.service';

@ApiTags('Workflows')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('workflows')
export class WorkflowController {
  constructor(private readonly workflowService: WorkflowService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a workflow' })
  @ApiResponse({ status: 201, description: 'Workflow created' })
  async create(
    @Body()
    body: {
      name: string;
      entity?: string;
    },
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.create(body, tenant.id);
  }

  @Get()
  @ApiOperation({ summary: 'List workflows' })
  @ApiQuery({ name: 'entity', required: false, type: String })
  @ApiResponse({ status: 200, description: 'List of workflows' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query('entity') entity?: string,
  ) {
    return this.workflowService.findAll(tenant.id, entity);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a workflow by ID' })
  @ApiResponse({ status: 200, description: 'Workflow details' })
  @ApiResponse({ status: 404, description: 'Workflow not found' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.findOne(id, tenant.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a workflow' })
  @ApiResponse({ status: 200, description: 'Workflow updated' })
  @ApiResponse({ status: 404, description: 'Workflow not found' })
  async update(
    @Param('id') id: string,
    @Body() body: { name?: string; description?: string },
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.update(id, body, tenant.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a workflow' })
  @ApiResponse({ status: 200, description: 'Workflow deleted' })
  @ApiResponse({ status: 404, description: 'Workflow not found' })
  async delete(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.delete(id, tenant.id);
  }

  @Post(':id/statuses')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a status to a workflow' })
  @ApiResponse({ status: 201, description: 'Status added' })
  @ApiResponse({ status: 409, description: 'Status already exists' })
  async addStatus(
    @Param('id') id: string,
    @Body() status: { name: string; slug: string; color?: string; sortOrder?: number; isFinal?: boolean; isInitial?: boolean },
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.addStatus(id, status, tenant.id);
  }

  @Delete(':id/statuses/:statusName')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a status from a workflow' })
  @ApiResponse({ status: 200, description: 'Status removed' })
  @ApiResponse({ status: 404, description: 'Status not found' })
  async removeStatus(
    @Param('id') id: string,
    @Param('statusName') statusName: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.removeStatus(id, statusName, tenant.id);
  }

  @Post(':id/transitions')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a transition to a workflow' })
  @ApiResponse({ status: 201, description: 'Transition added' })
  @ApiResponse({ status: 409, description: 'Transition already exists' })
  async addTransition(
    @Param('id') id: string,
    @Body() transition: { fromSlug: string; toSlug: string; name?: string },
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.addTransition(id, transition, tenant.id);
  }

  @Delete(':id/transitions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a transition from a workflow' })
  @ApiQuery({ name: 'from', required: true, type: String })
  @ApiQuery({ name: 'to', required: true, type: String })
  @ApiResponse({ status: 200, description: 'Transition removed' })
  @ApiResponse({ status: 404, description: 'Transition not found' })
  async removeTransition(
    @Param('id') id: string,
    @Query('from') from: string,
    @Query('to') to: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.removeTransition(id, from, to, tenant.id);
  }

  @Get(':id/transitions/:currentStatus')
  @ApiOperation({ summary: 'Get available transitions for a status' })
  @ApiResponse({ status: 200, description: 'Available transitions' })
  async getAvailableTransitions(
    @Param('id') id: string,
    @Param('currentStatus') currentStatus: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.workflowService.getAvailableTransitions(
      id,
      currentStatus,
      tenant.id,
    );
  }

  @Post(':id/validate-transition')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate a status transition' })
  @ApiResponse({ status: 200, description: 'Validation result' })
  async validateTransition(
    @Param('id') id: string,
    @Body() body: { currentStatus: string; newStatus: string },
    @CurrentTenant() tenant: RequestTenant,
  ) {
    const isValid = await this.workflowService.validateTransition(
      id,
      body.currentStatus,
      body.newStatus,
      tenant.id,
    );
    return { valid: isValid };
  }

  @Post('seed-default')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Seed the default task workflow' })
  @ApiResponse({ status: 201, description: 'Default workflow seeded' })
  async seedDefault(@CurrentTenant() tenant: RequestTenant) {
    return this.workflowService.seedDefaultWorkflow(tenant.id);
  }
}
