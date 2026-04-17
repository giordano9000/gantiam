import { Injectable, LoggerService as NestLoggerService, Scope } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as winston from 'winston';

export interface LogContext {
  tenantId?: string;
  userId?: string;
  requestId?: string;
  [key: string]: unknown;
}

@Injectable({ scope: Scope.TRANSIENT })
export class AppLoggerService implements NestLoggerService {
  private logger: winston.Logger;
  private context: string = 'Application';
  private tenantContext: LogContext = {};

  constructor(private readonly configService: ConfigService) {
    const env = this.configService.get<string>('app.env', 'development');
    const appName = this.configService.get<string>('app.name', 'SaaS Platform');
    const debug = this.configService.get<boolean>('app.debug', false);

    const transports: winston.transport[] = [];

    if (env === 'production') {
      // Production: structured JSON to stdout
      transports.push(
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.timestamp({ format: 'ISO' }),
            winston.format.json(),
          ),
        }),
      );
    } else {
      // Development: colorized, human-readable output
      transports.push(
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
            winston.format.colorize({ all: true }),
            winston.format.printf(({ timestamp, level, message, context, ...meta }) => {
              const ctx = context || this.context;
              const metaStr = Object.keys(meta).length > 0
                ? ` ${JSON.stringify(meta)}`
                : '';
              return `${timestamp} [${ctx}] ${level}: ${message}${metaStr}`;
            }),
          ),
        }),
      );
    }

    // File transport for errors in all environments
    if (env !== 'test') {
      transports.push(
        new winston.transports.File({
          filename: 'logs/error.log',
          level: 'error',
          format: winston.format.combine(
            winston.format.timestamp({ format: 'ISO' }),
            winston.format.json(),
          ),
          maxsize: 10 * 1024 * 1024, // 10MB
          maxFiles: 5,
        }),
      );

      transports.push(
        new winston.transports.File({
          filename: 'logs/combined.log',
          format: winston.format.combine(
            winston.format.timestamp({ format: 'ISO' }),
            winston.format.json(),
          ),
          maxsize: 10 * 1024 * 1024, // 10MB
          maxFiles: 10,
        }),
      );
    }

    this.logger = winston.createLogger({
      level: debug ? 'debug' : env === 'production' ? 'info' : 'debug',
      defaultMeta: {
        service: appName,
      },
      transports,
      exitOnError: false,
    });
  }

  /**
   * Set the logging context (typically the class name).
   */
  setContext(context: string): void {
    this.context = context;
  }

  /**
   * Set tenant-specific context that will be included in all subsequent log entries.
   */
  setTenantContext(context: LogContext): void {
    this.tenantContext = { ...context };
  }

  /**
   * Clear the tenant context.
   */
  clearTenantContext(): void {
    this.tenantContext = {};
  }

  log(message: string, ...optionalParams: unknown[]): void {
    const { meta, context } = this.extractParams(optionalParams);
    this.logger.info(message, {
      context: context || this.context,
      ...this.tenantContext,
      ...meta,
    });
  }

  error(message: string, ...optionalParams: unknown[]): void {
    const { meta, context, stack } = this.extractParams(optionalParams);
    this.logger.error(message, {
      context: context || this.context,
      stack,
      ...this.tenantContext,
      ...meta,
    });
  }

  warn(message: string, ...optionalParams: unknown[]): void {
    const { meta, context } = this.extractParams(optionalParams);
    this.logger.warn(message, {
      context: context || this.context,
      ...this.tenantContext,
      ...meta,
    });
  }

  debug(message: string, ...optionalParams: unknown[]): void {
    const { meta, context } = this.extractParams(optionalParams);
    this.logger.debug(message, {
      context: context || this.context,
      ...this.tenantContext,
      ...meta,
    });
  }

  verbose(message: string, ...optionalParams: unknown[]): void {
    const { meta, context } = this.extractParams(optionalParams);
    this.logger.verbose(message, {
      context: context || this.context,
      ...this.tenantContext,
      ...meta,
    });
  }

  fatal(message: string, ...optionalParams: unknown[]): void {
    const { meta, context, stack } = this.extractParams(optionalParams);
    this.logger.error(message, {
      context: context || this.context,
      level: 'fatal',
      stack,
      ...this.tenantContext,
      ...meta,
    });
  }

  /**
   * Create a child logger with additional default metadata.
   */
  child(meta: Record<string, unknown>): AppLoggerService {
    const child = Object.create(this) as AppLoggerService;
    child.tenantContext = { ...this.tenantContext, ...meta };
    return child;
  }

  private extractParams(optionalParams: unknown[]): {
    meta: Record<string, unknown>;
    context?: string;
    stack?: string;
  } {
    let meta: Record<string, unknown> = {};
    let context: string | undefined;
    let stack: string | undefined;

    for (const param of optionalParams) {
      if (typeof param === 'string') {
        // If it looks like a stack trace, treat it as such
        if (param.includes('\n') && param.includes('at ')) {
          stack = param;
        } else {
          context = param;
        }
      } else if (param instanceof Error) {
        stack = param.stack;
        meta['errorName'] = param.name;
        meta['errorMessage'] = param.message;
      } else if (typeof param === 'object' && param !== null) {
        meta = { ...meta, ...(param as Record<string, unknown>) };
      }
    }

    return { meta, context, stack };
  }
}
