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
import {
  CalendarService,
  CalendarEventType,
  CalendarFilters,
} from '../services/calendar.service';

@ApiTags('Calendar')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('events')
  @ApiOperation({
    summary: 'Get calendar events for a date range',
    description:
      'Aggregates tasks, milestones, availability, invoice due dates, and project dates into a unified calendar format.',
  })
  @ApiQuery({
    name: 'startDate',
    required: true,
    type: String,
    example: '2026-04-01',
  })
  @ApiQuery({
    name: 'endDate',
    required: true,
    type: String,
    example: '2026-04-30',
  })
  @ApiQuery({
    name: 'types',
    required: false,
    type: String,
    isArray: true,
    enum: CalendarEventType,
    description: 'Filter by event types (comma-separated)',
  })
  @ApiQuery({ name: 'projectId', required: false, type: String })
  @ApiQuery({ name: 'assigneeId', required: false, type: String })
  @ApiResponse({ status: 200, description: 'List of calendar events' })
  async getEvents(
    @CurrentTenant() tenant: RequestTenant,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('types') types?: string,
    @Query('projectId') projectId?: string,
    @Query('assigneeId') assigneeId?: string,
  ) {
    const filters: CalendarFilters = {};

    if (types) {
      filters.types = types.split(',') as CalendarEventType[];
    }
    if (projectId) filters.projectId = projectId;
    if (assigneeId) filters.assigneeId = assigneeId;

    return this.calendarService.getEvents(
      tenant.id,
      startDate,
      endDate,
      filters,
    );
  }
}
