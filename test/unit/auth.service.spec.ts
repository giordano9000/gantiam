import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { AuthService } from '@core/auth/services/auth.service';
import { PrismaService } from '@infrastructure/database/prisma.service';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

jest.mock('uuid', () => ({
  v4: jest.fn(() => '00000000-0000-4000-8000-000000000000'),
}));

const mockPrismaService = () => ({
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  tenant: {
    create: jest.fn(),
  },
  role: {
    create: jest.fn(),
  },
  tenantUser: {
    create: jest.fn(),
  },
  refreshToken: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  $transaction: jest.fn(),
});

const mockJwtService = () => ({
  signAsync: jest.fn(),
});

const mockConfigService = () => ({
  get: jest.fn((key: string, defaultValue?: string) => {
    const map: Record<string, string> = {
      'jwt.accessSecret': 'test-access-secret',
      'jwt.refreshSecret': 'test-refresh-secret',
      'jwt.accessExpiresIn': '15m',
      'jwt.refreshExpiresIn': '7d',
      'jwt.issuer': 'saas-platform-test',
    };
    return map[key] ?? defaultValue;
  }),
});

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe('AuthService', () => {
  let service: AuthService;
  let prisma: ReturnType<typeof mockPrismaService>;
  let jwtService: ReturnType<typeof mockJwtService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useFactory: mockPrismaService },
        { provide: JwtService, useFactory: mockJwtService },
        { provide: ConfigService, useFactory: mockConfigService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    prisma = module.get(PrismaService);
    jwtService = module.get(JwtService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // -------------------------------------------------------------------------
  // register
  // -------------------------------------------------------------------------

  describe('register', () => {
    const registerDto = {
      email: 'newuser@example.com',
      password: 'P@ssw0rd123',
      firstName: 'John',
      lastName: 'Doe',
      tenantName: 'Test Corp',
    };

    it('should create a new user and tenant, then return tokens', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');

      const mockTenant = { id: 'tenant-1', name: 'Test Corp', slug: 'test-corp-abc12345' };
      const mockAdminRole = { id: 'role-admin', name: 'admin' };
      const mockMemberRole = { id: 'role-member', name: 'member' };
      const mockViewerRole = { id: 'role-viewer', name: 'viewer' };
      const mockUser = {
        id: 'user-1',
        email: 'newuser@example.com',
        firstName: 'John',
        lastName: 'Doe',
      };

      prisma.$transaction.mockImplementation(async (fn: (tx: any) => Promise<any>) => {
        const tx = {
          tenant: { create: jest.fn().mockResolvedValue(mockTenant) },
          role: {
            create: jest
              .fn()
              .mockResolvedValueOnce(mockAdminRole)
              .mockResolvedValueOnce(mockMemberRole)
              .mockResolvedValueOnce(mockViewerRole),
          },
          user: { create: jest.fn().mockResolvedValue(mockUser) },
          tenantUser: { create: jest.fn().mockResolvedValue({}) },
        };
        return fn(tx);
      });

      jwtService.signAsync
        .mockResolvedValueOnce('access-token-value')
        .mockResolvedValueOnce('refresh-token-value');

      prisma.refreshToken.create.mockResolvedValue({});

      const result = await service.register(registerDto);

      expect(result).toHaveProperty('accessToken', 'access-token-value');
      expect(result).toHaveProperty('refreshToken', 'refresh-token-value');
      expect(result.user.email).toBe('newuser@example.com');
      expect(result.user.firstName).toBe('John');
      expect(result.user.tenantId).toBe('tenant-1');
      expect(result.user.role).toBe('admin');
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'newuser@example.com' },
      });
    });

    it('should throw ConflictException if email already exists', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

      await expect(service.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // login
  // -------------------------------------------------------------------------

  describe('login', () => {
    const loginDto = { email: 'user@example.com', password: 'P@ssw0rd123' };

    const mockUserWithTenant = {
      id: 'user-1',
      email: 'user@example.com',
      firstName: 'Jane',
      lastName: 'Doe',
      passwordHash: 'hashed-password',
      isActive: true,
      deletedAt: null,
      tenants: [
        {
          tenantId: 'tenant-1',
          tenant: { id: 'tenant-1', status: 'ACTIVE' },
          role: { name: 'admin' },
        },
      ],
    };

    it('should return tokens on valid credentials', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUserWithTenant);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      prisma.user.update.mockResolvedValue({});

      jwtService.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');
      prisma.refreshToken.create.mockResolvedValue({});

      const result = await service.login(loginDto);

      expect(result).toHaveProperty('accessToken', 'access-token');
      expect(result).toHaveProperty('refreshToken', 'refresh-token');
      expect(result.user).toMatchObject({
        id: 'user-1',
        email: 'user@example.com',
        tenantId: 'tenant-1',
        role: 'admin',
      });
      expect(bcrypt.compare).toHaveBeenCalledWith('P@ssw0rd123', 'hashed-password');
    });

    it('should throw UnauthorizedException on wrong password', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUserWithTenant);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException when user not found', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // refreshTokens
  // -------------------------------------------------------------------------

  describe('refreshTokens', () => {
    it('should rotate tokens when a valid refresh token is provided', async () => {
      const storedToken = {
        id: 'rt-1',
        token: 'old-refresh-token',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400_000),
        user: {
          id: 'user-1',
          email: 'user@example.com',
          isActive: true,
          deletedAt: null,
          tenants: [
            {
              tenantId: 'tenant-1',
              role: { name: 'admin' },
            },
          ],
        },
      };

      prisma.refreshToken.findUnique.mockResolvedValue(storedToken);
      prisma.refreshToken.update.mockResolvedValue({});
      prisma.refreshToken.create.mockResolvedValue({});

      jwtService.signAsync
        .mockResolvedValueOnce('new-access-token')
        .mockResolvedValueOnce('new-refresh-token');

      const result = await service.refreshTokens('user-1', 'old-refresh-token');

      expect(result).toHaveProperty('accessToken', 'new-access-token');
      expect(result).toHaveProperty('refreshToken', 'new-refresh-token');
      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'rt-1' },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('should throw UnauthorizedException when token is not found', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(
        service.refreshTokens('user-1', 'bad-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException when token has been revoked', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-1',
        userId: 'user-1',
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400_000),
        user: { id: 'user-1' },
      });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.refreshTokens('user-1', 'revoked-token'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
