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
import { TagsService } from '../services/tags.service';
import { CreateTagDto, UpdateTagDto, AssignTagDto } from '../dto';

@ApiTags('Tags')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a tag' })
  @ApiResponse({ status: 201, description: 'Tag created' })
  @ApiResponse({ status: 409, description: 'Tag name already exists' })
  async create(
    @Body() dto: CreateTagDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.tagsService.create(dto, tenant.id);
  }

  @Get()
  @ApiOperation({ summary: 'List all tags' })
  @ApiQuery({ name: 'category', required: false, type: String })
  @ApiResponse({ status: 200, description: 'List of tags' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query('category') category?: string,
  ) {
    return this.tagsService.findAll(tenant.id, category);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a tag by ID' })
  @ApiResponse({ status: 200, description: 'Tag details' })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.tagsService.findOne(id, tenant.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a tag' })
  @ApiResponse({ status: 200, description: 'Tag updated' })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateTagDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.tagsService.update(id, dto, tenant.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a tag and all its assignments' })
  @ApiResponse({ status: 200, description: 'Tag deleted' })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  async delete(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.tagsService.delete(id, tenant.id);
  }

  @Post('assign')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Assign a tag to an entity' })
  @ApiResponse({ status: 201, description: 'Tag assigned' })
  @ApiResponse({ status: 409, description: 'Tag already assigned' })
  async assign(
    @Body() dto: AssignTagDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.tagsService.assign(dto.tagId, dto.entity, dto.entityId, tenant.id);
  }

  @Delete('assign/:tagId/:entity/:entityId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a tag from an entity' })
  @ApiResponse({ status: 200, description: 'Tag removed from entity' })
  @ApiResponse({ status: 404, description: 'Assignment not found' })
  async removeAssignment(
    @Param('tagId') tagId: string,
    @Param('entity') entity: string,
    @Param('entityId') entityId: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.tagsService.remove(tagId, entity, entityId, tenant.id);
  }

  @Get('entity/:entity/:entityId')
  @ApiOperation({ summary: 'Get tags for an entity' })
  @ApiResponse({ status: 200, description: 'Tags for the entity' })
  async getByEntity(
    @Param('entity') entity: string,
    @Param('entityId') entityId: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.tagsService.getByEntity(entity, entityId, tenant.id);
  }

  @Get(':id/entities')
  @ApiOperation({ summary: 'Get entities that have a specific tag' })
  @ApiQuery({ name: 'entity', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Entities with the tag' })
  async getEntitiesByTag(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
    @Query('entity') entity?: string,
  ) {
    return this.tagsService.getEntitiesByTag(id, tenant.id, entity);
  }
}
