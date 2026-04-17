import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';

export const QUEUE_NAMES = {
  EMAIL: 'email',
  NOTIFICATION: 'notification',
  BILLING: 'billing',
  EXPORT: 'export',
  IMPORT: 'import',
  CLEANUP: 'cleanup',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.get<string>('redis.host', 'localhost'),
          port: configService.get<number>('redis.port', 6379),
          password: configService.get<string>('redis.password'),
          db: configService.get<number>('redis.db', 0),
        },
        defaultJobOptions: {
          removeOnComplete: configService.get<number>(
            'queue.defaultJobOptions.removeOnComplete',
            100,
          ),
          removeOnFail: configService.get<number>(
            'queue.defaultJobOptions.removeOnFail',
            500,
          ),
          attempts: configService.get<number>(
            'queue.defaultJobOptions.attempts',
            3,
          ),
          backoff: {
            type: 'exponential' as const,
            delay: configService.get<number>(
              'queue.defaultJobOptions.backoff.delay',
              1000,
            ),
          },
        },
      }),
    }),
    BullModule.registerQueue(
      { name: QUEUE_NAMES.EMAIL },
      { name: QUEUE_NAMES.NOTIFICATION },
      { name: QUEUE_NAMES.BILLING },
      { name: QUEUE_NAMES.EXPORT },
      { name: QUEUE_NAMES.IMPORT },
      { name: QUEUE_NAMES.CLEANUP },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
