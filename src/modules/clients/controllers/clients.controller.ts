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
} from '@nestjs/swagger';
import { JwtAuthGuard } from '@core/auth/guards/jwt-auth.guard';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { CurrentTenant } from '@common/decorators/current-tenant.decorator';
import { RequireModule } from '@common/decorators/require-module.decorator';
import { RequestUser, RequestTenant } from '@common/interfaces';
import { ClientsService } from '../services/clients.service';
import {
  CreateClientDto,
  UpdateClientDto,
  QueryClientDto,
  CreateClientContactDto,
} from '../dto';

@ApiTags('Clients')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@RequireModule('projects')
@Controller('clients')
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new client' })
  @ApiResponse({ status: 201, description: 'Client created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async create(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Body() dto: CreateClientDto,
  ) {
    return this.clientsService.create(tenant.id, user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List clients with pagination, filtering, and search' })
  @ApiResponse({ status: 200, description: 'Paginated list of clients' })
  async findAll(
    @CurrentTenant() tenant: RequestTenant,
    @Query() query: QueryClientDto,
  ) {
    return this.clientsService.findAll(tenant.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a client by ID' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Client details with contacts and projects' })
  @ApiResponse({ status: 404, description: 'Client not found' })
  async findOne(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clientsService.findOne(tenant.id, id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a client' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Client updated successfully' })
  @ApiResponse({ status: 404, description: 'Client not found' })
  async update(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientDto,
  ) {
    return this.clientsService.update(tenant.id, id, user.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a client' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Client deleted successfully' })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @ApiResponse({ status: 409, description: 'Client has active projects' })
  async delete(
    @CurrentTenant() tenant: RequestTenant,
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clientsService.delete(tenant.id, id, user.id);
  }

  // =============================================
  // Contact management
  // =============================================

  @Get(':id/contacts')
  @ApiOperation({ summary: 'Get all contacts for a client' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'List of client contacts' })
  @ApiResponse({ status: 404, description: 'Client not found' })
  async getContacts(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.clientsService.getContacts(tenant.id, id);
  }

  @Post(':id/contacts')
  @ApiOperation({ summary: 'Add a contact to a client' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @ApiResponse({ status: 201, description: 'Contact added successfully' })
  @ApiResponse({ status: 404, description: 'Client not found' })
  async addContact(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateClientContactDto,
  ) {
    return this.clientsService.addContact(tenant.id, id, dto);
  }

  @Delete(':id/contacts/:contactId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a contact from a client' })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Client ID' })
  @ApiParam({ name: 'contactId', type: 'string', format: 'uuid', description: 'Contact ID' })
  @ApiResponse({ status: 200, description: 'Contact removed successfully' })
  @ApiResponse({ status: 404, description: 'Client or contact not found' })
  async removeContact(
    @CurrentTenant() tenant: RequestTenant,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
  ) {
    return this.clientsService.removeContact(tenant.id, id, contactId);
  }
}
