import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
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
  ApiQuery,
} from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser, CurrentTenant } from '@common/decorators';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { BillingService } from '../services/billing.service';
import {
  CreateInvoiceDto,
  CreateInvoiceFromTimesheetsDto,
  UpdateInvoiceStatusDto,
} from '../dto';

@ApiTags('Billing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Post('invoices')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new invoice' })
  @ApiResponse({ status: 201, description: 'Invoice created successfully' })
  async createInvoice(
    @Body() dto: CreateInvoiceDto,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.billingService.createInvoice(dto, tenant.id, user.id);
  }

  @Post('invoices/from-timesheets')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an invoice from timesheets' })
  @ApiResponse({
    status: 201,
    description: 'Invoice created from timesheets successfully',
  })
  async createInvoiceFromTimesheets(
    @Body() dto: CreateInvoiceFromTimesheetsDto,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.billingService.createInvoiceFromTimesheets(
      dto,
      tenant.id,
      user.id,
    );
  }

  @Get('invoices')
  @ApiOperation({ summary: 'List invoices' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'perPage', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'clientId', required: false, type: String })
  @ApiQuery({ name: 'projectId', required: false, type: String })
  @ApiResponse({ status: 200, description: 'List of invoices' })
  async listInvoices(
    @CurrentTenant() tenant: RequestTenant,
    @Query('page') page?: number,
    @Query('perPage') perPage?: number,
    @Query('status') status?: string,
    @Query('clientId') clientId?: string,
    @Query('projectId') projectId?: string,
  ) {
    return this.billingService.listInvoices(tenant.id, {
      page: page ? Number(page) : undefined,
      perPage: perPage ? Number(perPage) : undefined,
      status,
      clientId,
      projectId,
    });
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'Get invoice by ID' })
  @ApiResponse({ status: 200, description: 'Invoice details' })
  @ApiResponse({ status: 404, description: 'Invoice not found' })
  async getInvoice(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.billingService.getInvoice(id, tenant.id);
  }

  @Patch('invoices/:id/status')
  @ApiOperation({ summary: 'Update invoice status' })
  @ApiResponse({ status: 200, description: 'Invoice status updated' })
  @ApiResponse({ status: 400, description: 'Invalid status transition' })
  @ApiResponse({ status: 404, description: 'Invoice not found' })
  async updateInvoiceStatus(
    @Param('id') id: string,
    @Body() dto: UpdateInvoiceStatusDto,
    @CurrentUser() user: RequestUser,
    @CurrentTenant() tenant: RequestTenant,
  ) {
    return this.billingService.updateStatus(id, dto, tenant.id, user.id);
  }

  @Get('invoices/:id/pdf')
  @ApiOperation({ summary: 'Generate invoice PDF' })
  @ApiResponse({ status: 200, description: 'PDF buffer returned' })
  @ApiResponse({ status: 404, description: 'Invoice not found' })
  async generatePDF(
    @Param('id') id: string,
    @CurrentTenant() tenant: RequestTenant,
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.billingService.generatePDF(id, tenant.id);

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="invoice-${id}.pdf"`,
      'Content-Length': pdfBuffer.length,
    });

    res.end(pdfBuffer);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get billing summary' })
  @ApiResponse({ status: 200, description: 'Billing summary' })
  async getBillingSummary(@CurrentTenant() tenant: RequestTenant) {
    return this.billingService.getBillingSummary(tenant.id);
  }
}
