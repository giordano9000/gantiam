import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';

import { allConfigs } from './config';

// Infrastructure
import { PrismaModule } from './infrastructure/database/prisma.module';
import { CacheModule } from './infrastructure/cache/cache.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { LoggerModule } from './infrastructure/logger/logger.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { EventsModule } from './infrastructure/events/events.module';

// Core
import { AuthModule } from './core/auth/auth.module';
import { TenantModule } from './core/tenant/tenant.module';
import { UserModule } from './core/user/user.module';
import { ModuleSystemModule } from './core/module-system/module-system.module';

// Feature Modules
import { ProjectsModule } from './modules/projects/projects.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { TimesheetsModule } from './modules/timesheets/timesheets.module';
import { TeamsModule } from './modules/teams/teams.module';
import { ClientsModule } from './modules/clients/clients.module';
import { ResourcesModule } from './modules/resources/resources.module';
import { BillingModule } from './modules/billing/billing.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AuditLogModule } from './modules/audit-log/audit-log.module';
import { FilesModule } from './modules/files/files.module';
import { CommentsModule } from './modules/comments/comments.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { WorkflowModule } from './modules/workflow/workflow.module';
import { TagsModule } from './modules/tags/tags.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { PermissionsModule } from './modules/permissions/permissions.module';

// Guards
import { JwtAuthGuard } from './core/auth/guards/jwt-auth.guard';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      load: allConfigs,
      envFilePath: [`.env.${process.env.NODE_ENV || 'development'}`, '.env'],
      expandVariables: true,
      cache: true,
    }),

    // Rate limiting
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        throttlers: [
          {
            name: 'short',
            ttl: configService.get<number>('THROTTLE_SHORT_TTL', 1000),
            limit: configService.get<number>('THROTTLE_SHORT_LIMIT', 10),
          },
          {
            name: 'medium',
            ttl: configService.get<number>('THROTTLE_MEDIUM_TTL', 10000),
            limit: configService.get<number>('THROTTLE_MEDIUM_LIMIT', 50),
          },
          {
            name: 'long',
            ttl: configService.get<number>('THROTTLE_LONG_TTL', 60000),
            limit: configService.get<number>('THROTTLE_LONG_LIMIT', 200),
          },
        ],
      }),
    }),

    // Scheduled tasks
    ScheduleModule.forRoot(),

    // Infrastructure
    PrismaModule,
    CacheModule,
    QueueModule,
    LoggerModule,
    StorageModule,
    EventsModule,

    // Core
    AuthModule,
    TenantModule,
    UserModule,
    ModuleSystemModule,

    // Feature Modules
    ProjectsModule,
    TasksModule,
    TimesheetsModule,
    TeamsModule,
    ClientsModule,
    ResourcesModule,
    BillingModule,
    NotificationsModule,
    AuditLogModule,
    FilesModule,
    CommentsModule,
    DashboardModule,
    WorkflowModule,
    TagsModule,
    CalendarModule,
    PermissionsModule,
  ],
  providers: [
    // Global JWT guard - all routes protected by default, use @Public() to opt out
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Global rate limiting
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
