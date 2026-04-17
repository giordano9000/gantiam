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
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { CurrentTenant } from '@common/decorators/current-tenant.decorator';
import { RequireModule } from '@common/decorators/require-module.decorator';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { TeamsService } from '../services/teams.service';
import { CreateTeamDto, UpdateTeamDto, AddTeamMemberDto } from '../dto';

@ApiTags('Teams')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@RequireModule('projects')
@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new team' })
  @ApiResponse({ status: 201, description: 'Team created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async create(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateTeamDto,
  ) {
    return this.teamsService.create(tenant.id, user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List all teams with optional search' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'perPage', required: false, type: Number, example: 20 })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Paginated list of teams' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query('page') page?: number,
    @Query('perPage') perPage?: number,
    @Query('search') search?: string,
  ) {
    return this.teamsService.findAll(tenant.id, page, perPage, search);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a team by ID' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Team details with members and projects' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async findOne(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamsService.findOne(tenant.id, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a team' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Team updated successfully' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async update(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeamDto,
  ) {
    return this.teamsService.update(tenant.id, id, user.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a team' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Team deleted successfully' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async delete(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamsService.delete(tenant.id, id, user.id);
  }

  // =============================================
  // Member management
  // =============================================

  @Get(':id/members')
  @ApiOperation({ summary: 'Get all members of a team' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'List of team members' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  async getMembers(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamsService.getMembers(tenant.id, id);
  }

  @Post(':id/members')
  @ApiOperation({ summary: 'Add a member to a team' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Member added successfully' })
  @ApiResponse({ status: 404, description: 'Team not found' })
  @ApiResponse({ status: 409, description: 'User is already a member' })
  async addMember(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddTeamMemberDto,
  ) {
    return this.teamsService.addMember(tenant.id, id, dto, user.id);
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a member from a team' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Team ID' })
  @ApiParam({ name: 'userId', type: 'string', format: 'uuid', description: 'User ID to remove' })
  @ApiResponse({ status: 200, description: 'Member removed successfully' })
  @ApiResponse({ status: 404, description: 'Team or member not found' })
  async removeMember(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.teamsService.removeMember(tenant.id, id, userId, user.id);
  }
}
