import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { ErrorResponse } from './http-exception.filter';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(
    exception: Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { status, message, error } = this.mapPrismaError(exception);

    const errorResponse: ErrorResponse = {
      statusCode: status,
      message,
      error,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    this.logger.error(
      `Prisma Error ${exception.code}: ${exception.message}`,
      exception.meta ? JSON.stringify(exception.meta) : undefined,
    );

    response.status(status).json(errorResponse);
  }

  private mapPrismaError(
    exception: Prisma.PrismaClientKnownRequestError,
  ): { status: number; message: string; error: string } {
    switch (exception.code) {
      case 'P2002': {
        const target = (exception.meta?.target as string[]) || [];
        const fields = target.join(', ');
        return {
          status: HttpStatus.CONFLICT,
          message: fields
            ? `A record with this ${fields} already exists`
            : 'A record with these unique fields already exists',
          error: 'Conflict',
        };
      }

      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          message: 'The requested record was not found',
          error: 'Not Found',
        };

      case 'P2003': {
        const field = (exception.meta?.field_name as string) || 'field';
        return {
          status: HttpStatus.BAD_REQUEST,
          message: `Foreign key constraint failed on ${field}`,
          error: 'Bad Request',
        };
      }

      case 'P2014':
        return {
          status: HttpStatus.BAD_REQUEST,
          message:
            'The change you are trying to make would violate a required relation',
          error: 'Bad Request',
        };

      case 'P2021': {
        const table = (exception.meta?.table as string) || 'unknown';
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          message: `The table ${table} does not exist in the current database`,
          error: 'Internal Server Error',
        };
      }

      case 'P2022': {
        const column = (exception.meta?.column as string) || 'unknown';
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          message: `The column ${column} does not exist in the current database`,
          error: 'Internal Server Error',
        };
      }

      case 'P2024':
        return {
          status: HttpStatus.REQUEST_TIMEOUT,
          message:
            'A timeout occurred while waiting for a database operation to complete',
          error: 'Request Timeout',
        };

      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          message: `An unexpected database error occurred (${exception.code})`,
          error: 'Internal Server Error',
        };
    }
  }
}
