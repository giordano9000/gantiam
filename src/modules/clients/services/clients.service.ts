import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { PaginatedResult } from '@common/interfaces';
import {
  CreateClientDto,
  UpdateClientDto,
  QueryClientDto,
  CreateClientContactDto,
} from '../dto';

@Injectable()
export class ClientsService {
  private readonly logger = new Logger(ClientsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(tenantId: string, userId: string, dto: CreateClientDto) {
    this.prisma.setTenantId(tenantId);

    const client = await this.prisma.client.create({
      data: {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        company: dto.company,
        address: dto.address,
        city: dto.city,
        country: dto.country,
        website: dto.website,
        notes: dto.notes,
        status: dto.status ?? 'ACTIVE',
        billingRate: dto.billingRate,
        currency: dto.currency ?? 'USD',
        tenantId,
      },
    });

    this.logger.log(`Client created: ${client.id} by user ${userId}`);
    this.eventEmitter.emit('client.created', { client, tenantId, userId });

    return client;
  }

  async findAll(
    tenantId: string,
    query: QueryClientDto,
  ): Promise<PaginatedResult<any>> {
    this.prisma.setTenantId(tenantId);

    const {
      page = 1,
      perPage = 20,
      status,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;

    const where: Record<string, any> = { tenantId };

    if (status) {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.client.findMany({
        where,
        include: {
          _count: { select: { projects: true, contacts: true } },
        },
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
      this.prisma.client.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        perPage,
        lastPage: Math.ceil(total / perPage),
      },
    };
  }

  async findOne(tenantId: string, id: string) {
    this.prisma.setTenantId(tenantId);

    const client = await this.prisma.client.findFirst({
      where: { id, tenantId },
      include: {
        contacts: { orderBy: { isPrimary: 'desc' } },
        projects: {
          select: { id: true, name: true, code: true, status: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        _count: { select: { projects: true, contacts: true } },
      },
    });

    if (!client) {
      throw new NotFoundException(`Client with ID "${id}" not found`);
    }

    return client;
  }

  async update(tenantId: string, id: string, userId: string, dto: UpdateClientDto) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.client.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Client with ID "${id}" not found`);
    }

    const client = await this.prisma.client.update({
      where: { id },
      data: { ...dto },
    });

    this.logger.log(`Client updated: ${id} by user ${userId}`);
    this.eventEmitter.emit('client.updated', { client, tenantId, userId, changes: dto });

    return client;
  }

  async delete(tenantId: string, id: string, userId: string) {
    this.prisma.setTenantId(tenantId);

    const existing = await this.prisma.client.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Client with ID "${id}" not found`);
    }

    // Check if client has active projects
    const activeProjects = await this.prisma.project.count({
      where: {
        clientId: id,
        tenantId,
        status: { in: ['ACTIVE', 'PLANNING'] },
      },
    });

    if (activeProjects > 0) {
      throw new ConflictException(
        `Cannot delete client with ${activeProjects} active project(s). Archive or complete them first.`,
      );
    }

    await this.prisma.client.delete({ where: { id } });

    this.logger.log(`Client deleted: ${id} by user ${userId}`);
    this.eventEmitter.emit('client.deleted', { clientId: id, tenantId, userId });

    return { deleted: true };
  }

  // =============================================
  // Contact management
  // =============================================

  async addContact(tenantId: string, clientId: string, dto: CreateClientContactDto) {
    this.prisma.setTenantId(tenantId);

    const client = await this.prisma.client.findFirst({
      where: { id: clientId, tenantId },
    });

    if (!client) {
      throw new NotFoundException(`Client with ID "${clientId}" not found`);
    }

    // If the new contact is primary, unset existing primary
    if (dto.isPrimary) {
      await this.prisma.clientContact.updateMany({
        where: { clientId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    const contact = await this.prisma.clientContact.create({
      data: {
        clientId,
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        role: dto.role,
        isPrimary: dto.isPrimary ?? false,
      },
    });

    this.logger.log(`Contact added to client ${clientId}: ${contact.id}`);
    this.eventEmitter.emit('client.contact.added', { contact, clientId, tenantId });

    return contact;
  }

  async removeContact(tenantId: string, clientId: string, contactId: string) {
    this.prisma.setTenantId(tenantId);

    const client = await this.prisma.client.findFirst({
      where: { id: clientId, tenantId },
    });

    if (!client) {
      throw new NotFoundException(`Client with ID "${clientId}" not found`);
    }

    const contact = await this.prisma.clientContact.findFirst({
      where: { id: contactId, clientId },
    });

    if (!contact) {
      throw new NotFoundException(`Contact with ID "${contactId}" not found`);
    }

    await this.prisma.clientContact.delete({ where: { id: contactId } });

    this.logger.log(`Contact ${contactId} removed from client ${clientId}`);

    return { removed: true };
  }

  async getContacts(tenantId: string, clientId: string) {
    this.prisma.setTenantId(tenantId);

    const client = await this.prisma.client.findFirst({
      where: { id: clientId, tenantId },
    });

    if (!client) {
      throw new NotFoundException(`Client with ID "${clientId}" not found`);
    }

    return this.prisma.clientContact.findMany({
      where: { clientId },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
    });
  }
}
