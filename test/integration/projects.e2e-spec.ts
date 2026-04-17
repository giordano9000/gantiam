import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '@/app.module';
import { AuthModule } from '@core/auth/auth.module';
import { PrismaService } from '@infrastructure/database/prisma.service';

describe('ProjectsController (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  // Auth state for two separate tenants
  let tenant1Token: string;
  let tenant1Id: string;
  let tenant2Token: string;

  let createdProjectId: string;

  const uniqueSuffix = Date.now();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule, AuthModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    // Register two users in different tenants
    const res1 = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: `proj-e2e-user1-${uniqueSuffix}@test.com`,
        password: 'P@ssw0rd123',
        firstName: 'User',
        lastName: 'One',
        tenantName: `E2E Tenant A ${uniqueSuffix}`,
      });

    tenant1Token = res1.body.accessToken;
    tenant1Id = res1.body.user.tenantId;

    const res2 = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: `proj-e2e-user2-${uniqueSuffix}@test.com`,
        password: 'P@ssw0rd123',
        firstName: 'User',
        lastName: 'Two',
        tenantName: `E2E Tenant B ${uniqueSuffix}`,
      });

    tenant2Token = res2.body.accessToken;
  });

  afterAll(async () => {
    // Best-effort cleanup
    const emails = [
      `proj-e2e-user1-${uniqueSuffix}@test.com`,
      `proj-e2e-user2-${uniqueSuffix}@test.com`,
    ];
    for (const email of emails) {
      const user = await prisma.user.findUnique({ where: { email } });
      if (user) {
        const tenantUsers = await prisma.tenantUser.findMany({
          where: { userId: user.id },
        });
        for (const tu of tenantUsers) {
          await prisma.tenant.delete({ where: { id: tu.tenantId } }).catch(() => {});
        }
        await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
      }
    }
    await app.close();
  });

  // -------------------------------------------------------------------------
  // CRUD
  // -------------------------------------------------------------------------

  describe('POST /projects', () => {
    it('should create a project for the authenticated tenant', async () => {
      const response = await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${tenant1Token}`)
        .send({
          name: 'E2E Test Project',
          description: 'Created via E2E test',
          code: `E2E-${uniqueSuffix}`,
          status: 'PLANNING',
          priority: 'HIGH',
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.name).toBe('E2E Test Project');
      expect(response.body.tenantId).toBe(tenant1Id);

      createdProjectId = response.body.id;
    });

    it('should return 401 without auth', async () => {
      await request(app.getHttpServer())
        .post('/projects')
        .send({ name: 'No Auth Project', code: 'NOAUTH' })
        .expect(401);
    });

    it('should return 400 for missing required fields', async () => {
      await request(app.getHttpServer())
        .post('/projects')
        .set('Authorization', `Bearer ${tenant1Token}`)
        .send({}) // name is required
        .expect(400);
    });
  });

  describe('GET /projects', () => {
    it('should list projects with pagination meta', async () => {
      const response = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${tenant1Token}`)
        .query({ page: 1, perPage: 10 })
        .expect(200);

      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('meta');
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.meta).toHaveProperty('total');
      expect(response.body.meta).toHaveProperty('page');
      expect(response.body.meta).toHaveProperty('perPage');
      expect(response.body.meta).toHaveProperty('lastPage');
    });

    it('should not return projects belonging to another tenant', async () => {
      const response = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${tenant2Token}`)
        .expect(200);

      // tenant2 should not see tenant1's project
      const ids = response.body.data.map((p: any) => p.id);
      expect(ids).not.toContain(createdProjectId);
    });
  });

  describe('GET /projects/:id', () => {
    it('should return the project by id', async () => {
      const response = await request(app.getHttpServer())
        .get(`/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${tenant1Token}`)
        .expect(200);

      expect(response.body.id).toBe(createdProjectId);
      expect(response.body.name).toBe('E2E Test Project');
    });

    it('should return 404 for a project in another tenant', async () => {
      await request(app.getHttpServer())
        .get(`/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${tenant2Token}`)
        .expect(404);
    });
  });

  describe('PATCH /projects/:id', () => {
    it('should update the project', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${tenant1Token}`)
        .send({ name: 'Updated E2E Project', status: 'ACTIVE' })
        .expect(200);

      expect(response.body.name).toBe('Updated E2E Project');
      expect(response.body.status).toBe('ACTIVE');
    });

    it('should return 404 when updating another tenant project', async () => {
      await request(app.getHttpServer())
        .patch(`/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${tenant2Token}`)
        .send({ name: 'Hacked Name' })
        .expect(404);
    });
  });

  describe('DELETE /projects/:id', () => {
    it('should return 404 when deleting another tenant project', async () => {
      await request(app.getHttpServer())
        .delete(`/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${tenant2Token}`)
        .expect(404);
    });

    it('should soft-delete the project', async () => {
      const response = await request(app.getHttpServer())
        .delete(`/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${tenant1Token}`)
        .expect(200);

      expect(response.body).toHaveProperty('deleted', true);
    });

    it('should return 404 after deletion', async () => {
      await request(app.getHttpServer())
        .get(`/projects/${createdProjectId}`)
        .set('Authorization', `Bearer ${tenant1Token}`)
        .expect(404);
    });
  });

  // -------------------------------------------------------------------------
  // Pagination
  // -------------------------------------------------------------------------

  describe('Pagination', () => {
    const projectCodes: string[] = [];

    beforeAll(async () => {
      // Create 5 projects to test pagination
      for (let i = 0; i < 5; i++) {
        const code = `PG-${uniqueSuffix}-${i}`;
        projectCodes.push(code);
        await request(app.getHttpServer())
          .post('/projects')
          .set('Authorization', `Bearer ${tenant1Token}`)
          .send({
            name: `Pagination Project ${i}`,
            code,
            priority: 'MEDIUM',
          });
      }
    });

    it('should return only the requested page size', async () => {
      const response = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${tenant1Token}`)
        .query({ page: 1, perPage: 2 })
        .expect(200);

      expect(response.body.data.length).toBeLessThanOrEqual(2);
      expect(response.body.meta.perPage).toBe(2);
    });

    it('should respect page parameter', async () => {
      const page1 = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${tenant1Token}`)
        .query({ page: 1, perPage: 2 })
        .expect(200);

      const page2 = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${tenant1Token}`)
        .query({ page: 2, perPage: 2 })
        .expect(200);

      // Pages should contain different data
      const ids1 = page1.body.data.map((p: any) => p.id);
      const ids2 = page2.body.data.map((p: any) => p.id);
      const overlap = ids1.filter((id: string) => ids2.includes(id));
      expect(overlap.length).toBe(0);
    });

    it('should support filtering by status', async () => {
      const response = await request(app.getHttpServer())
        .get('/projects')
        .set('Authorization', `Bearer ${tenant1Token}`)
        .query({ status: 'PLANNING' })
        .expect(200);

      for (const project of response.body.data) {
        expect(project.status).toBe('PLANNING');
      }
    });
  });
});
