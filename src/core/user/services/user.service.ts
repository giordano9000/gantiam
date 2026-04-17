import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '@infrastructure/database/prisma.service';
import { CreateUserDto, InviteUserDto, UpdateUserDto } from '../dto';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);
  private readonly BCRYPT_SALT_ROUNDS = 12;

  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto, tenantId: string) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('A user with this email address already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, this.BCRYPT_SALT_ROUNDS);

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          isActive: true,
        },
      });

      // Resolve the role to assign
      let roleId = dto.roleId;
      if (!roleId) {
        const defaultRole = await tx.role.findFirst({
          where: { tenantId, name: 'member', isSystem: true },
        });
        if (defaultRole) {
          roleId = defaultRole.id;
        }
      }

      if (roleId) {
        await tx.tenantUser.create({
          data: {
            tenantId,
            userId: user.id,
            roleId,
            isOwner: false,
            status: 'ACTIVE',
          },
        });
      }

      return user;
    });

    this.logger.log(`User created: ${result.email} in tenant ${tenantId}`);

    return this.sanitizeUser(result);
  }

  async findById(userId: string) {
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
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async findByEmail(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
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
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async update(userId: string, dto: UpdateUserDto) {
    await this.findById(userId);

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.firstName !== undefined && { firstName: dto.firstName }),
        ...(dto.lastName !== undefined && { lastName: dto.lastName }),
        ...(dto.avatar !== undefined && { avatar: dto.avatar }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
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
        updatedAt: true,
      },
    });

    this.logger.log(`User updated: ${updated.email}`);
    return updated;
  }

  async softDelete(userId: string) {
    await this.findById(userId);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        deletedAt: new Date(),
        isActive: false,
      },
    });

    this.logger.log(`User soft-deleted: ${userId}`);
    return { message: 'User deleted successfully' };
  }

  async listTenantUsers(
    tenantId: string,
    options?: { page?: number; limit?: number; status?: string },
  ) {
    const page = options?.page || 1;
    const limit = options?.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (options?.status) {
      where.status = options.status;
    }

    const [tenantUsers, total] = await Promise.all([
      this.prisma.tenantUser.findMany({
        where,
        skip,
        take: limit,
        orderBy: { joinedAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              avatar: true,
              isActive: true,
              lastLoginAt: true,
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
      }),
      this.prisma.tenantUser.count({ where }),
    ]);

    return {
      data: tenantUsers.map((tu) => ({
        id: tu.id,
        user: tu.user,
        role: tu.role,
        isOwner: tu.isOwner,
        status: tu.status,
        joinedAt: tu.joinedAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async inviteUserToTenant(dto: InviteUserDto, tenantId: string) {
    // Check if the user already exists
    let user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    const result = await this.prisma.$transaction(async (tx) => {
      // If user does not exist, create with a temporary password
      if (!user) {
        const tempPassword = uuidv4();
        const passwordHash = await bcrypt.hash(tempPassword, this.BCRYPT_SALT_ROUNDS);

        user = await tx.user.create({
          data: {
            email: dto.email.toLowerCase(),
            passwordHash,
            firstName: dto.firstName,
            lastName: dto.lastName,
            isActive: true,
          },
        });
      }

      // Check if user is already a member of this tenant
      const existingMembership = await tx.tenantUser.findUnique({
        where: {
          tenantId_userId: {
            tenantId,
            userId: user!.id,
          },
        },
      });

      if (existingMembership) {
        if (existingMembership.status === 'ACTIVE') {
          throw new ConflictException('User is already a member of this tenant');
        }

        // Reactivate if previously left or suspended
        return tx.tenantUser.update({
          where: { id: existingMembership.id },
          data: {
            status: 'INVITED',
            leftAt: null,
          },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
              },
            },
            role: {
              select: { id: true, name: true },
            },
          },
        });
      }

      // Resolve role
      let roleId = dto.roleId;
      if (!roleId) {
        const defaultRole = await tx.role.findFirst({
          where: { tenantId, name: 'member', isSystem: true },
        });
        if (defaultRole) {
          roleId = defaultRole.id;
        }
      }

      if (!roleId) {
        throw new NotFoundException('No suitable role found for the tenant');
      }

      return tx.tenantUser.create({
        data: {
          tenantId,
          userId: user!.id,
          roleId,
          isOwner: false,
          status: 'INVITED',
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
          role: {
            select: { id: true, name: true },
          },
        },
      });
    });

    this.logger.log(`User ${dto.email} invited to tenant ${tenantId}`);
    return result;
  }

  async removeUserFromTenant(userId: string, tenantId: string) {
    const membership = await this.prisma.tenantUser.findUnique({
      where: {
        tenantId_userId: {
          tenantId,
          userId,
        },
      },
    });

    if (!membership) {
      throw new NotFoundException('User is not a member of this tenant');
    }

    if (membership.isOwner) {
      throw new ConflictException('Cannot remove the tenant owner. Transfer ownership first.');
    }

    await this.prisma.tenantUser.update({
      where: { id: membership.id },
      data: {
        status: 'LEFT',
        leftAt: new Date(),
      },
    });

    this.logger.log(`User ${userId} removed from tenant ${tenantId}`);
    return { message: 'User removed from tenant successfully' };
  }

  private sanitizeUser(user: any) {
    const { passwordHash, ...sanitized } = user;
    return sanitized;
  }
}
