import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  name: process.env.APP_NAME || 'SaaS Platform',
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.APP_PORT || '3000', 10),
  apiPrefix: process.env.API_PREFIX || 'api',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3001',
  debug: process.env.APP_DEBUG === 'true',
}));

export const databaseConfig = registerAs('database', () => ({
  url: process.env.DATABASE_URL,
  maxConnections: parseInt(process.env.DATABASE_MAX_CONNECTIONS || '10', 10),
  sslEnabled: process.env.DATABASE_SSL_ENABLED === 'true',
  logQueries: process.env.DATABASE_LOG_QUERIES === 'true',
}));

export const redisConfig = registerAs('redis', () => ({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379', 10),
  password: process.env.REDIS_PASSWORD || undefined,
  db: parseInt(process.env.REDIS_DB || '0', 10),
  keyPrefix: process.env.REDIS_KEY_PREFIX || 'saas:',
  ttl: parseInt(process.env.REDIS_DEFAULT_TTL || '3600', 10),
}));

export const jwtConfig = registerAs('jwt', () => ({
  accessSecret: process.env.JWT_ACCESS_SECRET || 'change-me-access-secret',
  refreshSecret: process.env.JWT_REFRESH_SECRET || 'change-me-refresh-secret',
  accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  issuer: process.env.JWT_ISSUER || 'saas-platform',
}));

export const storageConfig = registerAs('storage', () => ({
  driver: (process.env.STORAGE_DRIVER || 'local') as 'local' | 's3',
  localPath: process.env.STORAGE_LOCAL_PATH || './uploads',
  s3: {
    bucket: process.env.S3_BUCKET || '',
    region: process.env.S3_REGION || 'us-east-1',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  },
  maxFileSize: parseInt(process.env.STORAGE_MAX_FILE_SIZE || '10485760', 10), // 10MB
  allowedMimeTypes: (process.env.STORAGE_ALLOWED_MIME_TYPES || 'image/*,application/pdf').split(','),
}));

export const mailConfig = registerAs('mail', () => ({
  transport: process.env.MAIL_TRANSPORT || 'smtp',
  host: process.env.MAIL_HOST || 'localhost',
  port: parseInt(process.env.MAIL_PORT || '587', 10),
  secure: process.env.MAIL_SECURE === 'true',
  user: process.env.MAIL_USER || '',
  password: process.env.MAIL_PASSWORD || '',
  from: process.env.MAIL_FROM || 'noreply@saas-platform.com',
  fromName: process.env.MAIL_FROM_NAME || 'SaaS Platform',
}));

export const queueConfig = registerAs('queue', () => ({
  defaultJobOptions: {
    removeOnComplete: parseInt(process.env.QUEUE_REMOVE_ON_COMPLETE || '100', 10),
    removeOnFail: parseInt(process.env.QUEUE_REMOVE_ON_FAIL || '500', 10),
    attempts: parseInt(process.env.QUEUE_DEFAULT_ATTEMPTS || '3', 10),
    backoff: {
      type: 'exponential' as const,
      delay: parseInt(process.env.QUEUE_BACKOFF_DELAY || '1000', 10),
    },
  },
  limiter: {
    max: parseInt(process.env.QUEUE_RATE_LIMIT_MAX || '100', 10),
    duration: parseInt(process.env.QUEUE_RATE_LIMIT_DURATION || '1000', 10),
  },
}));

export const allConfigs = [
  appConfig,
  databaseConfig,
  redisConfig,
  jwtConfig,
  storageConfig,
  mailConfig,
  queueConfig,
];
