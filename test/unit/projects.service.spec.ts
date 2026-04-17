import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ProjectsService } from '@modules/projects/services/projects.service';
import { PrismaService } from '@infrastructure/database/prisma.service';

// ---------------------------------------------------------------------------
// Mock factories
// ---------------------------------------------------------------------------

const mockPrismaService = () => ({
  setTenantId: jest.fn(),
  project: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
  projectTeam: {
    findFirst: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    count: jest.fn(),
  },
  task: {
    groupBy: jest.fn(),
  },
  timeEntry: {
    aggregate: jest.fn(),
  },
});

const mockEventEmitter = () => ({
  emit: jest.fn(),
});

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TENANT_ID = 'tenant-1';
const USER_ID = 'user-1';
const PROJECT_ID = 'project-1';

const sampleProject = {
  id: PROJECT_ID,
  tenantId: TENANT_ID,
  name: 'Website Redesign',
  description: 'Redesign the corporate website',
  code: 'WEB-001',
  status: 'ACTIVE',
  priority: 'HIGH',
  clientId: null,
  budget: null,
  currency: 'USD',
  startDate: null,
  endDate: null,
  progress: 0,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  deletedAt: null,
};

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe('ProjectsService', () => {
  let service: ProjectsService;
  let prisma: ReturnType<typeof mockPrismaService>;
  let eventEmitter: ReturnType<typeof mockEventEmitter>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
        { provide: PrismaService, useFactory: mockPrismaService },
        { provide: EventEmitter2, useFactory: mockEventEmitter },
      ],
    }).compile();

    service = module.get<ProjectsService>(ProjectsService);
    prisma = module.get(PrismaService);
    eventEmitter = module.get(EventEmitter2);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  describe('create', () => {
    const createDto = {
      name: 'New Project',
      description: 'A brand new project',
      code: 'NEW-001',
    };

    it('should create a project and emit an event', async () => {
      prisma.project.findFirst.mockResolvedValue(null); // no code conflict
      const createdProject = { id: 'new-1', tenantId: TENANT_ID, ...createDto };
      prisma.project.create.mockResolvedValue(createdProject);

      const result = await service.create(TENANT_ID, USER_ID, createDto);

      expect(result).toEqual(createdProject);
      expect(prisma.setTenantId).toHaveBeenCalledWith(TENANT_ID);
      expect(prisma.project.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ name: 'New Project', code: 'NEW-001' }),
        }),
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'project.created',
        expect.objectContaining({ tenantId: TENANT_ID, userId: USER_ID }),
      );
    });

    it('should throw ConflictException when project code already exists', async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 'existing' });

      await expect(
        service.create(TENANT_ID, USER_ID, createDto),
      ).rejects.toThrow(ConflictException);
    });
  });

  // -------------------------------------------------------------------------
  // findAll (with pagination)
  // -------------------------------------------------------------------------

  describe('findAll', () => {
    it('should return paginated projects', async () => {
      const projects = [sampleProject];
      prisma.project.findMany.mockResolvedValue(projects);
      prisma.project.count.mockResolvedValue(1);

      const result = await service.findAll(TENANT_ID, { page: 1, perPage: 20 });

      expect(result.data).toEqual(projects);
      expect(result.meta).toEqual({
        total: 1,
        page: 1,
        perPage: 20,
        lastPage: 1,
      });
      expect(prisma.setTenantId).toHaveBeenCalledWith(TENANT_ID);
    });

    it('should apply filters to the query', async () => {
      prisma.project.findMany.mockResolvedValue([]);
      prisma.project.count.mockResolvedValue(0);

      await service.findAll(TENANT_ID, {
        page: 1,
        perPage: 10,
        status: 'ACTIVE' as any,
        search: 'redesign',
      });

      expect(prisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId: TENANT_ID,
            status: 'ACTIVE',
            OR: expect.arrayContaining([
              expect.objectContaining({ name: expect.objectContaining({ contains: 'redesign' }) }),
            ]),
          }),
          skip: 0,
          take: 10,
        }),
      );
    });

    it('should compute lastPage correctly for multiple pages', async () => {
      prisma.project.findMany.mockResolvedValue([sampleProject]);
      prisma.project.count.mockResolvedValue(45);

      const result = await service.findAll(TENANT_ID, { page: 2, perPage: 20 });

      expect(result.meta.lastPage).toBe(3);
      expect(result.meta.total).toBe(45);
    });
  });

  // -------------------------------------------------------------------------
  // findOne
  // -------------------------------------------------------------------------

  describe('findOne', () => {
    it('should return the project when it exists', async () => {
      prisma.project.findFirst.mockResolvedValue(sampleProject);

      const result = await service.findOne(TENANT_ID, PROJECT_ID);

      expect(result).toEqual(sampleProject);
      expect(prisma.project.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: PROJECT_ID, tenantId: TENANT_ID },
        }),
      );
    });

    it('should throw NotFoundException when not found', async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne(TENANT_ID, 'nonexistent'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  describe('update', () => {
    const updateDto = { name: 'Updated Project Name' };

    it('should update the project and emit an event', async () => {
      prisma.project.findFirst.mockResolvedValue(sampleProject);
      const updatedProject = { ...sampleProject, ...updateDto };
      prisma.project.update.mockResolvedValue(updatedProject);

      const result = await service.update(TENANT_ID, PROJECT_ID, USER_ID, updateDto);

      expect(result.name).toBe('Updated Project Name');
      expect(prisma.project.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: PROJECT_ID },
          data: expect.objectContaining({ name: 'Updated Project Name' }),
        }),
      );
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'project.updated',
        expect.objectContaining({ tenantId: TENANT_ID, userId: USER_ID }),
      );
    });

    it('should throw NotFoundException when project does not exist', async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        service.update(TENANT_ID, 'bad-id', USER_ID, updateDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when updating to an existing code', async () => {
      prisma.project.findFirst
        .mockResolvedValueOnce(sampleProject) // existing project
        .mockResolvedValueOnce({ id: 'other-project', code: 'TAKEN-001' }); // code conflict

      await expect(
        service.update(TENANT_ID, PROJECT_ID, USER_ID, { code: 'TAKEN-001' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // -------------------------------------------------------------------------
  // delete (soft delete)
  // -------------------------------------------------------------------------

  describe('delete', () => {
    it('should soft-delete the project and emit an event', async () => {
      prisma.project.findFirst.mockResolvedValue(sampleProject);
      prisma.project.delete.mockResolvedValue({ ...sampleProject, deletedAt: new Date() });

      const result = await service.delete(TENANT_ID, PROJECT_ID, USER_ID);

      expect(result).toEqual({ deleted: true });
      expect(prisma.project.delete).toHaveBeenCalledWith({
        where: { id: PROJECT_ID },
      });
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'project.deleted',
        expect.objectContaining({ projectId: PROJECT_ID, tenantId: TENANT_ID }),
      );
    });

    it('should throw NotFoundException when project does not exist', async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        service.delete(TENANT_ID, 'bad-id', USER_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
