import {
  Controller,
  Get,
  Query,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentTenant } from '@common/decorators';
import { RequestTenant } from '@common/interfaces';
import { AuditLogService } from '../services/audit-log.service';
import { QueryAuditLogDto } from '../dto';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('audit-logs')
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Get()
  @ApiOperation({ summary: 'List audit logs with filtering' })
  @ApiResponse({ status: 200, description: 'Paginated list of audit logs' })
  async listAuditLogs(
    @Query() query: QueryAuditLogDto,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.auditLogService.query(tenant.id, query);
  }

  @Get('export')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Export audit logs as JSON' })
  @ApiResponse({ status: 200, description: 'JSON export of audit logs' })
  async exportLogs(
    @Query() query: QueryAuditLogDto,
    @CurrentTenant() tenant: RequestTenant,
    @Res() res: Response,
  ) {
    const data = await this.auditLogService.exportAsJson(tenant.id, query);

    const filename = `audit-logs-${new Date().toISOString().split('T')[0]}.json`;

    res.set({
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });

    res.json(data);
  }
}
