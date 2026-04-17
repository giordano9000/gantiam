import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { RegisterDto, LoginDto } from '../dto';
import { JwtPayload } from '../strategies/jwt.strategy';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse extends TokenPair {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    tenantId: string;
    role: string;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly BCRYPT_SALT_ROUNDS = 12;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('A user with this email address already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.BCRYPT_SALT_ROUNDS);

    const result = await this.prisma.$transaction(async (tx) => {
      // Create tenant if tenantName is provided, otherwise create a personal tenant
      const tenantName = dto.tenantName || `${dto.firstName}'s Workspace`;
      const slug = this.generateSlug(tenantName);

      const tenant = await tx.tenant.create({
        data: {
          name: tenantName,
          slug,
          plan: 'FREE',
          status: 'ACTIVE',
          settings: {},
          metadata: {},
        },
      });

      // Create default admin role for the tenant
      const adminRole = await tx.role.create({
        data: {
          tenantId: tenant.id,
          name: 'admin',
          description: 'Tenant administrator with full access',
          isSystem: true,
        },
      });

      // Create default member role
      await tx.role.create({
        data: {
          tenantId: tenant.id,
          name: 'member',
          description: 'Regular team member',
          isSystem: true,
        },
      });

      // Create default viewer role
      await tx.role.create({
        data: {
          tenantId: tenant.id,
          name: 'viewer',
          description: 'Read-only access',
          isSystem: true,
        },
      });

      // Create the user
      const user = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          isActive: true,
          lastLoginAt: new Date(),
        },
      });

      // Associate user with tenant as owner
      await tx.tenantUser.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          roleId: adminRole.id,
          isOwner: true,
          status: 'ACTIVE',
        },
      });

      return { user, tenant, role: adminRole };
    });

    const tokens = await this.generateTokenPair({
      sub: result.user.id,
      email: result.user.email,
      tenantId: result.tenant.id,
      role: result.role.name,
    });

    await this.storeRefreshToken(result.user.id, tokens.refreshToken);

    this.logger.log(`User registered: ${result.user.email}, tenant: ${result.tenant.slug}`);

    return {
      ...tokens,
      user: {
        id: result.user.id,
        email: result.user.email,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
        tenantId: result.tenant.id,
        role: result.role.name,
      },
    };
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: {
        tenants: {
          where: { status: 'ACTIVE' },
          include: {
            tenant: { select: { id: true, status: true } },
            role: { select: { name: true } },
          },
          take: 1,
          orderBy: { joinedAt: 'asc' },
        },
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Your account has been deactivated');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.tenants.length === 0) {
      throw new UnauthorizedException('No active tenant membership found');
    }

    const tenantUser = user.tenants[0];

    if (tenantUser.tenant.status !== 'ACTIVE' && tenantUser.tenant.status !== 'TRIAL') {
      throw new UnauthorizedException('Your organization account is not active');
    }

    // Update last login timestamp
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.generateTokenPair({
      sub: user.id,
      email: user.email,
      tenantId: tenantUser.tenantId,
      role: tenantUser.role.name,
    });

    await this.storeRefreshToken(user.id, tokens.refreshToken);

    this.logger.log(`User logged in: ${user.email}`);

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        tenantId: tenantUser.tenantId,
        role: tenantUser.role.name,
      },
    };
  }

  async refreshTokens(
    userId: string,
    oldRefreshToken: string,
  ): Promise<TokenPair> {
    // Find the stored refresh token
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: oldRefreshToken },
      include: {
        user: {
          include: {
            tenants: {
              where: { status: 'ACTIVE' },
              include: {
                role: { select: { name: true } },
              },
              take: 1,
              orderBy: { joinedAt: 'asc' },
            },
          },
        },
      },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (storedToken.revokedAt) {
      // Token reuse detected - revoke all tokens for the user as a security measure
      this.logger.warn(
        `Refresh token reuse detected for user ${storedToken.userId}. Revoking all tokens.`,
      );
      await this.revokeAllUserTokens(storedToken.userId);
      throw new UnauthorizedException(
        'Refresh token has been revoked. Please log in again.',
      );
    }

    if (storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    if (storedToken.userId !== userId) {
      throw new UnauthorizedException('Token does not belong to this user');
    }

    const user = storedToken.user;
    if (!user.isActive || user.deletedAt) {
      throw new UnauthorizedException('User account is inactive');
    }

    if (user.tenants.length === 0) {
      throw new UnauthorizedException('No active tenant membership found');
    }

    const tenantUser = user.tenants[0];

    // Rotate: revoke the old token and issue a new pair
    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });

    const tokens = await this.generateTokenPair({
      sub: user.id,
      email: user.email,
      tenantId: tenantUser.tenantId,
      role: tenantUser.role.name,
    });

    await this.storeRefreshToken(user.id, tokens.refreshToken);

    this.logger.log(`Tokens refreshed for user: ${user.email}`);

    return tokens;
  }

  async logout(refreshToken: string): Promise<void> {
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
    });

    if (storedToken && !storedToken.revokedAt) {
      await this.prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revokedAt: new Date() },
      });
    }

    this.logger.log('User logged out, refresh token revoked');
  }

  async getProfile(userId: string, tenantId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        avatar: true,
        isActive: true,
        emailVerified: true,
        lastLoginAt: true,
        createdAt: true,
        tenants: {
          where: { tenantId },
          include: {
            tenant: {
              select: {
                id: true,
                name: true,
                slug: true,
                plan: true,
                status: true,
              },
            },
            role: {
              select: {
                id: true,
                name: true,
                description: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const tenantMembership = user.tenants[0];

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatar: user.avatar,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      tenant: tenantMembership?.tenant || null,
      role: tenantMembership?.role || null,
    };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async generateTokenPair(payload: JwtPayload): Promise<TokenPair> {
    const accessExpiresIn = this.configService.get<string>('jwt.accessExpiresIn', '15m');
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn', '7d');

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('jwt.accessSecret'),
        expiresIn: accessExpiresIn,
        issuer: this.configService.get<string>('jwt.issuer'),
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
        expiresIn: refreshExpiresIn,
        issuer: this.configService.get<string>('jwt.issuer'),
      }),
    ]);

    // Parse expiration to seconds for client convenience
    const expiresIn = this.parseExpiresIn(accessExpiresIn);

    return { accessToken, refreshToken, expiresIn };
  }

  private async storeRefreshToken(userId: string, token: string): Promise<void> {
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn', '7d');
    const expiresInMs = this.parseExpiresIn(refreshExpiresIn) * 1000;

    await this.prisma.refreshToken.create({
      data: {
        id: uuidv4(),
        token,
        userId,
        expiresAt: new Date(Date.now() + expiresInMs),
      },
    });
  }

  private async revokeAllUserTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  private generateSlug(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const suffix = uuidv4().split('-')[0];
    return `${base}-${suffix}`;
  }

  private parseExpiresIn(value: string): number {
    const match = value.match(/^(\d+)(s|m|h|d)$/);
    if (!match) return 900; // default 15 minutes

    const num = parseInt(match[1], 10);
    const unit = match[2];

    switch (unit) {
      case 's':
        return num;
      case 'm':
        return num * 60;
      case 'h':
        return num * 3600;
      case 'd':
        return num * 86400;
      default:
        return 900;
    }
  }
}
