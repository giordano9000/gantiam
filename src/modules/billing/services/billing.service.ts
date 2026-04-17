import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import {
  CreateInvoiceDto,
  CreateInvoiceFromTimesheetsDto,
  UpdateInvoiceStatusDto,
  InvoiceCurrency,
} from '../dto';
import { PaginatedResult } from '@common/interfaces';

export interface BillingSummary {
  totalInvoiced: number;
  totalPaid: number;
  totalOutstanding: number;
  totalOverdue: number;
  invoiceCount: number;
  currency: string;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async createInvoiceFromTimesheets(
    dto: CreateInvoiceFromTimesheetsDto,
    tenantId: string,
    userId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const project = await this.prisma.project.findFirst({
      where: { id: dto.projectId },
      include: { client: true },
    });

    if (!project) {
      throw new NotFoundException(`Project ${dto.projectId} not found`);
    }

    // Find uninvoiced timesheets: those that are not yet linked to any InvoiceItem
    const timesheets = await this.prisma.timesheet.findMany({
      where: {
        projectId: dto.projectId,
        date: {
          gte: new Date(dto.startDate),
          lte: new Date(dto.endDate),
        },
        invoiceItems: { none: {} },
      },
      include: { user: true },
    });

    if (timesheets.length === 0) {
      throw new BadRequestException(
        'No uninvoiced timesheets found for the given date range',
      );
    }

    const itemsByUser = new Map<
      string,
      { description: string; hours: number; rate: number; timesheetIds: string[] }
    >();

    for (const entry of timesheets) {
      const userName = entry.user
        ? `${entry.user.firstName} ${entry.user.lastName}`
        : 'Unknown';
      const key = entry.userId;
      const existing = itemsByUser.get(key);

      if (existing) {
        existing.hours += Number(entry.hours);
        existing.timesheetIds.push(entry.id);
      } else {
        itemsByUser.set(key, {
          description: `${userName} - ${project.name}`,
          hours: Number(entry.hours),
          rate: Number(entry.rate ?? 0),
          timesheetIds: [entry.id],
        });
      }
    }

    const items = Array.from(itemsByUser.values()).map((item) => ({
      description: item.description,
      quantity: item.hours,
      unitPrice: item.rate,
      timesheetIds: item.timesheetIds,
    }));

    const subtotal = items.reduce(
      (sum, item) => sum + item.quantity * item.unitPrice,
      0,
    );
    const taxRate = dto.taxRate ?? 0;
    const taxAmount = subtotal * (taxRate / 100);
    const total = subtotal + taxAmount;

    // Generate invoice number
    const invoiceCount = await this.prisma.invoice.count({
      where: { tenantId },
    });
    const invoiceNumber = `INV-${String(invoiceCount + 1).padStart(5, '0')}`;

    const invoice = await this.prisma.invoice.create({
      data: {
        tenantId,
        clientId: project.clientId!,
        projectId: dto.projectId,
        number: invoiceNumber,
        issueDate: new Date(dto.startDate),
        dueDate: new Date(
          new Date(dto.endDate).getTime() + 30 * 24 * 60 * 60 * 1000,
        ),
        subtotal,
        taxRate,
        taxAmount,
        total,
        currency: dto.currency ?? InvoiceCurrency.USD,
        status: 'DRAFT',
        notes: dto.notes,
        items: {
          create: items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            amount: item.quantity * item.unitPrice,
            timesheetId: item.timesheetIds[0],
          })),
        },
      },
      include: { items: true, client: true, project: true },
    });

    this.eventEmitter.emit('invoice.created', {
      invoiceId: invoice.id,
      tenantId,
      userId,
      total: invoice.total,
      source: 'timesheets',
    });

    this.logger.log(
      `Invoice ${invoice.id} created from timesheets for project ${dto.projectId}`,
    );

    return invoice;
  }

  async createInvoice(
    dto: CreateInvoiceDto,
    tenantId: string,
    userId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const subtotal = dto.items.reduce(
      (sum, item) => sum + item.quantity * item.unitPrice,
      0,
    );
    const taxRate = dto.taxRate ?? 0;
    const taxAmount = subtotal * (taxRate / 100);
    const total = subtotal + taxAmount;

    // Generate invoice number
    const invoiceCount = await this.prisma.invoice.count({
      where: { tenantId },
    });
    const invoiceNumber = `INV-${String(invoiceCount + 1).padStart(5, '0')}`;

    const invoice = await this.prisma.invoice.create({
      data: {
        tenantId,
        clientId: dto.clientId,
        projectId: dto.projectId,
        number: invoiceNumber,
        issueDate: new Date(dto.issueDate),
        dueDate: new Date(dto.dueDate),
        subtotal,
        taxRate,
        taxAmount,
        total,
        currency: dto.currency ?? InvoiceCurrency.USD,
        status: 'DRAFT',
        notes: dto.notes,
        items: {
          create: dto.items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            amount: item.quantity * item.unitPrice,
          })),
        },
      },
      include: { items: true, client: true, project: true },
    });

    this.eventEmitter.emit('invoice.created', {
      invoiceId: invoice.id,
      tenantId,
      userId,
      total: invoice.total,
      source: 'manual',
    });

    this.logger.log(`Invoice ${invoice.id} created manually`);

    return invoice;
  }

  async updateStatus(
    invoiceId: string,
    dto: UpdateInvoiceStatusDto,
    tenantId: string,
    userId: string,
  ) {
    this.prisma.setTenantId(tenantId);

    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found`);
    }

    const validTransitions: Record<string, string[]> = {
      DRAFT: ['SENT', 'CANCELLED'],
      SENT: ['PAID', 'OVERDUE', 'VOID'],
      OVERDUE: ['PAID', 'VOID'],
      PAID: [],
      CANCELLED: [],
      VOID: [],
    };

    const allowed = validTransitions[invoice.status] ?? [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Cannot transition invoice from ${invoice.status} to ${dto.status}`,
      );
    }

    const updatedInvoice = await this.prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        status: dto.status as any,
        ...(dto.status === 'PAID' ? { paidAt: new Date() } : {}),
      },
      include: { items: true, client: true, project: true },
    });

    this.eventEmitter.emit('invoice.statusChanged', {
      invoiceId,
      tenantId,
      userId,
      oldStatus: invoice.status,
      newStatus: dto.status,
      reason: dto.reason,
    });

    this.logger.log(
      `Invoice ${invoiceId} status changed from ${invoice.status} to ${dto.status}`,
    );

    return updatedInvoice;
  }

  async getInvoice(invoiceId: string, tenantId: string) {
    this.prisma.setTenantId(tenantId);

    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId },
      include: {
        items: true,
        client: true,
        project: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found`);
    }

    return invoice;
  }

  async listInvoices(
    tenantId: string,
    options: {
      page?: number;
      perPage?: number;
      status?: string;
      clientId?: string;
      projectId?: string;
    } = {},
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const page = options.page ?? 1;
    const perPage = options.perPage ?? 20;
    const skip = (page - 1) * perPage;

    const where: Record<string, unknown> = {};
    if (options.status) where.status = options.status;
    if (options.clientId) where.clientId = options.clientId;
    if (options.projectId) where.projectId = options.projectId;

    const [data, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        include: {
          client: { select: { id: true, name: true } },
          project: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: perPage,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        lastPage: Math.ceil(total / perPage),
        perPage,
      },
    };
  }

  async generatePDF(invoiceId: string, tenantId: string): Promise<Buffer> {
    const invoice = await this.getInvoice(invoiceId, tenantId);

    // Dynamic import to avoid issues if pdfkit is not installed
    const PDFDocument = (await import('pdfkit')).default;

    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        const chunks: Buffer[] = [];

        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // Header
        doc
          .fontSize(24)
          .font('Helvetica-Bold')
          .text('INVOICE', { align: 'right' });

        doc.moveDown(0.5);
        doc
          .fontSize(10)
          .font('Helvetica')
          .text(`Invoice #: ${invoice.number}`, { align: 'right' });
        doc.text(
          `Issue Date: ${new Date(invoice.issueDate).toLocaleDateString()}`,
          { align: 'right' },
        );
        doc.text(
          `Due Date: ${new Date(invoice.dueDate).toLocaleDateString()}`,
          { align: 'right' },
        );
        doc.text(`Status: ${invoice.status}`, { align: 'right' });

        doc.moveDown(1.5);

        // Client info
        if (invoice.client) {
          doc.fontSize(12).font('Helvetica-Bold').text('Bill To:');
          doc.fontSize(10).font('Helvetica').text(invoice.client.name);
          if (invoice.client.email) doc.text(invoice.client.email);
          if (invoice.client.address) doc.text(invoice.client.address);
        }

        doc.moveDown(1.5);

        // Project info
        if (invoice.project) {
          doc.fontSize(10).font('Helvetica').text(`Project: ${invoice.project.name}`);
          doc.moveDown(1);
        }

        // Table header
        const tableTop = doc.y;
        const colDescription = 50;
        const colQuantity = 300;
        const colRate = 380;
        const colAmount = 460;

        doc.fontSize(10).font('Helvetica-Bold');
        doc.text('Description', colDescription, tableTop);
        doc.text('Qty', colQuantity, tableTop);
        doc.text('Rate', colRate, tableTop);
        doc.text('Amount', colAmount, tableTop);

        doc
          .moveTo(colDescription, tableTop + 15)
          .lineTo(540, tableTop + 15)
          .stroke();

        // Table rows
        let rowY = tableTop + 25;
        doc.font('Helvetica');

        for (const item of invoice.items) {
          if (rowY > 700) {
            doc.addPage();
            rowY = 50;
          }

          doc.text(item.description, colDescription, rowY, { width: 240 });
          doc.text(String(item.quantity), colQuantity, rowY);
          doc.text(
            `${invoice.currency ?? 'USD'} ${Number(item.unitPrice).toFixed(2)}`,
            colRate,
            rowY,
          );
          doc.text(
            `${invoice.currency ?? 'USD'} ${Number(item.amount).toFixed(2)}`,
            colAmount,
            rowY,
          );

          rowY += 20;
        }

        // Totals
        doc
          .moveTo(colRate, rowY + 5)
          .lineTo(540, rowY + 5)
          .stroke();

        rowY += 15;
        doc.font('Helvetica');
        doc.text('Subtotal:', colRate, rowY);
        doc.text(
          `${invoice.currency ?? 'USD'} ${Number(invoice.subtotal).toFixed(2)}`,
          colAmount,
          rowY,
        );

        if (Number(invoice.taxRate) > 0) {
          rowY += 20;
          doc.text(`Tax (${invoice.taxRate}%):`, colRate, rowY);
          doc.text(
            `${invoice.currency ?? 'USD'} ${Number(invoice.taxAmount).toFixed(2)}`,
            colAmount,
            rowY,
          );
        }

        rowY += 20;
        doc.font('Helvetica-Bold');
        doc.text('Total:', colRate, rowY);
        doc.text(
          `${invoice.currency ?? 'USD'} ${Number(invoice.total).toFixed(2)}`,
          colAmount,
          rowY,
        );

        // Notes
        if (invoice.notes) {
          doc.moveDown(3);
          doc.fontSize(10).font('Helvetica-Bold').text('Notes:');
          doc.font('Helvetica').text(invoice.notes);
        }

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  async getBillingSummary(tenantId: string): Promise<BillingSummary> {
    this.prisma.setTenantId(tenantId);

    const invoices = await this.prisma.invoice.findMany({
      where: { status: { not: 'CANCELLED' } },
      select: { total: true, status: true, currency: true },
    });

    const totalInvoiced = invoices.reduce(
      (sum, inv) => sum + Number(inv.total),
      0,
    );
    const totalPaid = invoices
      .filter((inv) => inv.status === 'PAID')
      .reduce((sum, inv) => sum + Number(inv.total), 0);
    const totalOutstanding = invoices
      .filter((inv) => ['SENT', 'OVERDUE'].includes(inv.status))
      .reduce((sum, inv) => sum + Number(inv.total), 0);
    const totalOverdue = invoices
      .filter((inv) => inv.status === 'OVERDUE')
      .reduce((sum, inv) => sum + Number(inv.total), 0);

    const primaryCurrency =
      invoices.length > 0 ? (invoices[0].currency ?? 'USD') : 'USD';

    return {
      totalInvoiced,
      totalPaid,
      totalOutstanding,
      totalOverdue,
      invoiceCount: invoices.length,
      currency: primaryCurrency,
    };
  }
}
