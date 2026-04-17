import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser, CurrentTenant } from '@common/decorators';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { FilesService, UploadedFile as FilePayload } from '../services/files.service';
import { UploadFileDto, ListFilesQueryDto } from '../dto';

@ApiTags('Files')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post('upload')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB default
    }),
  )
  @ApiOperation({ summary: 'Upload a file' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        entity: { type: 'string', example: 'project' },
        entityId: { type: 'string', example: 'clx1234567890' },
        description: { type: 'string', example: 'Project document' },
      },
      required: ['file', 'entity', 'entityId'],
    },
  })
  @ApiResponse({ status: 201, description: 'File uploaded successfully' })
  @ApiResponse({ status: 400, description: 'Invalid file or file too large' })
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadFileDto,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    const filePayload: FilePayload = {
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      buffer: file.buffer,
    };

    return this.filesService.upload(
      filePayload,
      dto.entity,
      dto.entityId,
      tenant.id,
      user.id,
      dto.description,
    );
  }

  @Get('download/:id')
  @ApiOperation({ summary: 'Download a file' })
  @ApiResponse({ status: 200, description: 'File downloaded' })
  @ApiResponse({ status: 404, description: 'File not found' })
  async downloadFile(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
    @Res() res: Response,
  ) {
    const { buffer, filename, mimetype } =
      await this.filesService.download(id, tenant.id);

    res.set({
      'Content-Type': mimetype,
      'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"`,
      'Content-Length': buffer.length,
    });

    res.end(buffer);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a file' })
  @ApiResponse({ status: 204, description: 'File deleted successfully' })
  @ApiResponse({ status: 404, description: 'File not found' })
  async deleteFile(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    await this.filesService.delete(id, tenant.id, user.id);
  }

  @Get()
  @ApiOperation({ summary: 'List files by entity' })
  @ApiResponse({ status: 200, description: 'List of files for entity' })
  async listFiles(
    @Query() query: ListFilesQueryDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.filesService.listByEntity(
      query.entity,
      query.entityId,
      tenant.id,
    );
  }
}
