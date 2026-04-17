import {
  Controller,
  Get,
  Query,
  UseGuards,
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
import { DashboardService } from '../services/dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('kpis')
  @ApiOperation({ summary: 'Get key performance indicators' })
  @ApiResponse({ status: 200, description: 'KPIs for the tenant' })
  async getKPIs(@CurrentTenant() tenant: RequestTenant) {
    return this.dashboardService.getKPIs(tenant.id);
  }

  @Get('project-progress')
  @ApiOperation({ summary: 'Get project progress overview' })
  @ApiResponse({ status: 200, description: 'Project progress data' })
  async getProjectProgress(@CurrentTenant() tenant: RequestTenant) {
    return this.dashboardService.getProjectProgress(tenant.id);
  }

  @Get('resource-utilization')
  @ApiOperation({ summary: 'Get resource utilization metrics' })
  @ApiQuery({ name: 'startDate', required: true, type: String, example: '2026-03-01' })
  @ApiQuery({ name: 'endDate', required: true, type: String, example: '2026-03-31' })
  @ApiResponse({ status: 200, description: 'Resource utilization data' })
  async getResourceUtilization(
    @CurrentTenant() tenant: RequestTenant,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.dashboardService.getResourceUtilization(tenant.id, {
      startDate,
      endDate,
    });
  }

  @Get('time-tracking')
  @ApiOperation({ summary: 'Get time tracking analytics' })
  @ApiQuery({ name: 'startDate', required: true, type: String, example: '2026-03-01' })
  @ApiQuery({ name: 'endDate', required: true, type: String, example: '2026-03-31' })
  @ApiResponse({ status: 200, description: 'Time tracking analytics' })
  async getTimeTrackingAnalytics(
    @CurrentTenant() tenant: RequestTenant,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.dashboardService.getTimeTrackingAnalytics(tenant.id, {
      startDate,
      endDate,
    });
  }
}
