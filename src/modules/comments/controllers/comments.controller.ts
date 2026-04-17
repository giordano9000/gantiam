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
import { CurrentUser, CurrentTenant } from '@common/decorators';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { CommentsService } from '../services/comments.service';
import { CreateCommentDto, UpdateCommentDto } from '../dto';

@ApiTags('Comments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a comment' })
  @ApiResponse({ status: 201, description: 'Comment created successfully' })
  async createComment(
    @Body() dto: CreateCommentDto,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.commentsService.create(dto, tenant.id, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a comment' })
  @ApiResponse({ status: 200, description: 'Comment updated successfully' })
  @ApiResponse({ status: 403, description: 'Not the author of the comment' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  async updateComment(
    @Param('id') id: string,
    @Body() dto: UpdateCommentDto,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.commentsService.update(id, dto, tenant.id, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a comment (soft delete)' })
  @ApiResponse({ status: 200, description: 'Comment deleted successfully' })
  @ApiResponse({ status: 403, description: 'Not the author of the comment' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  async deleteComment(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.commentsService.delete(id, tenant.id, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'List comments for an entity' })
  @ApiQuery({ name: 'entity', required: true, type: String })
  @ApiQuery({ name: 'entityId', required: true, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Paginated list of comments with threaded replies',
  })
  async listComments(
    @Query('entity') entity: string,
    @Query('entityId') entityId: string,
    @CurrentTenant() tenant: RequestTenant,
    @Query('page') page?: number,
    @Query('perPage') perPage?: number,
  ) {
    return this.commentsService.getByEntity(entity, entityId, tenant.id, {
      page: page ? Number(page) : undefined,
      perPage: perPage ? Number(perPage) : undefined,
    });
  }

  @Get(':id/thread')
  @ApiOperation({ summary: 'Get a comment thread' })
  @ApiResponse({ status: 200, description: 'Comment with threaded replies' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  async getThread(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.commentsService.getThread(id, tenant.id);
  }
}
