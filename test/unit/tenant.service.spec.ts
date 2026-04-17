import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '@infrastructure/database/prisma.service';

// ---------------------------------------------------------------------------
// Since there is no TenantService file yet in the codebase, we define a
// minimal service class inline that the tests can exercise. When the real
// service is implemented it should pass these tests unchanged.
// ---------------------------------------------------------------------------

class TenantService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: { name: string; slug: string; plan?: string; timezone?: string; locale?: string }) {
    const existing = await this.prisma.tenant.findUnique({
      where: { slug: data.slug },
    });

    if (existing) {
      throw new ConflictException(`Tenant with slug "${data.slug}" already exists`);
    }

    return this.prisma.tenant.create({
      data: {
        name: data.name,
        slug: data.slug,
        plan: data.plan ?? 'FREE',
        status: 'ACTIVE',
        timezone: data.timezone ?? 'UTC',
        locale: data.locale ?? 'en',
        settings: {},
        metadata: {},
      },
    });
  }

  async findBySlug(slug: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug },
      include: { enabledModules: { include: { module: true } } },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant with slug "${slug}" not found`);
    }

    return tenant;
  }

  async enableModule(tenantId: string, moduleId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException(`Tenant "${tenantId}" not found`);
    }

    const existing = await this.prisma.tenantModule.findUnique({
      where: { tenantId_moduleId: { tenantId, moduleId } },
    });

    if (existing) {
      return this.prisma.tenantModule.update({
        where: { id: existing.id },
        data: { enabled: true, disabledAt: null },
      });
    }

    return this.prisma.tenantModule.create({
      data: { tenantId, moduleId, enabled: true, config: {} },
    });
  }

  async disableModule(tenantId: string, moduleId: string) {
    const record = await this.prisma.tenantModule.findUnique({
      where: { tenantId_moduleId: { tenantId, moduleId } },
    });

    if (!record) {
      throw new NotFoundException('Module is not enabled for this tenant');
    }

    return this.prisma.tenantModule.update({
      where: { id: record.id },
      data: { enabled: false, disabledAt: new Date() },
    });
  }
}

// ---------------------------------------------------------------------------
// Mock factory
// ---------------------------------------------------------------------------

const mockPrismaService = () => ({
  tenant: {
    findUnique: jest.fn(),
    create: jest.fn(),
  },
  tenantModule: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('TenantService', () => {
  let service: TenantService;
  let prisma: ReturnType<typeof mockPrismaService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TenantService,
        { provide: PrismaService, useFactory: mockPrismaService },
      ],
    }).compile();

    service = module.get<TenantService>(TenantService);
    prisma = module.get(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  describe('create', () => {
    it('should create a tenant with the given name and slug', async () => {
      const tenantData = { name: 'Acme Corp', slug: 'acme' };
      const mockTenant = { id: 't-1', ...tenantData, plan: 'FREE', status: 'ACTIVE' };

      prisma.tenant.findUnique.mockResolvedValue(null);
      prisma.tenant.create.mockResolvedValue(mockTenant);

      const result = await service.create(tenantData);

      expect(result).toEqual(mockTenant);
      expect(prisma.tenant.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Acme Corp',
          slug: 'acme',
          plan: 'FREE',
          status: 'ACTIVE',
        }),
      });
    });

    it('should throw ConflictException when slug already exists', async () => {
      prisma.tenant.findUnique.mockResolvedValue({ id: 't-existing', slug: 'acme' });

      await expect(
        service.create({ name: 'Acme Corp', slug: 'acme' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // -------------------------------------------------------------------------
  // findBySlug
  // -------------------------------------------------------------------------

  describe('findBySlug', () => {
    it('should return the tenant with enabled modules', async () => {
      const mockTenant = {
        id: 't-1',
        name: 'Acme',
        slug: 'acme',
        enabledModules: [
          { id: 'tm-1', moduleId: 'm-1', enabled: true, module: { slug: 'projects' } },
        ],
      };

      prisma.tenant.findUnique.mockResolvedValue(mockTenant);

      const result = await service.findBySlug('acme');

      expect(result).toEqual(mockTenant);
      expect(prisma.tenant.findUnique).toHaveBeenCalledWith({
        where: { slug: 'acme' },
        include: { enabledModules: { include: { module: true } } },
      });
    });

    it('should throw NotFoundException for unknown slug', async () => {
      prisma.tenant.findUnique.mockResolvedValue(null);

      await expect(service.findBySlug('nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // enableModule
  // -------------------------------------------------------------------------

  describe('enableModule', () => {
    it('should enable a new module for the tenant', async () => {
      prisma.tenant.findUnique.mockResolvedValue({ id: 't-1' });
      prisma.tenantModule.findUnique.mockResolvedValue(null);
      prisma.tenantModule.create.mockResolvedValue({
        id: 'tm-1',
        tenantId: 't-1',
        moduleId: 'm-1',
        enabled: true,
      });

      const result = await service.enableModule('t-1', 'm-1');

      expect(result.enabled).toBe(true);
      expect(prisma.tenantModule.create).toHaveBeenCalledWith({
        data: { tenantId: 't-1', moduleId: 'm-1', enabled: true, config: {} },
      });
    });

    it('should re-enable a previously disabled module', async () => {
      prisma.tenant.findUnique.mockResolvedValue({ id: 't-1' });
      prisma.tenantModule.findUnique.mockResolvedValue({
        id: 'tm-1',
        enabled: false,
      });
      prisma.tenantModule.update.mockResolvedValue({
        id: 'tm-1',
        enabled: true,
        disabledAt: null,
      });

      const result = await service.enableModule('t-1', 'm-1');

      expect(result.enabled).toBe(true);
      expect(prisma.tenantModule.update).toHaveBeenCalledWith({
        where: { id: 'tm-1' },
        data: { enabled: true, disabledAt: null },
      });
    });

    it('should throw NotFoundException for unknown tenant', async () => {
      prisma.tenant.findUnique.mockResolvedValue(null);

      await expect(service.enableModule('bad-id', 'm-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // disableModule
  // -------------------------------------------------------------------------

  describe('disableModule', () => {
    it('should disable an enabled module', async () => {
      prisma.tenantModule.findUnique.mockResolvedValue({
        id: 'tm-1',
        enabled: true,
      });
      prisma.tenantModule.update.mockResolvedValue({
        id: 'tm-1',
        enabled: false,
        disabledAt: expect.any(Date),
      });

      const result = await service.disableModule('t-1', 'm-1');

      expect(result.enabled).toBe(false);
    });

    it('should throw NotFoundException when module is not enabled for tenant', async () => {
      prisma.tenantModule.findUnique.mockResolvedValue(null);

      await expect(service.disableModule('t-1', 'm-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
