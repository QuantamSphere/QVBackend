import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

type RequestLogger = {
  error: (context: Record<string, unknown>, message: string) => void;
  warn: (context: Record<string, unknown>, message: string) => void;
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { id?: string; log?: RequestLogger }>();
    const response = http.getResponse<Response>();
    const statusCode = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const requestId = request.id ?? request.header('x-request-id') ?? 'unavailable';

    if (request.log) {
      if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
        request.log.error({ requestId, statusCode }, 'Unhandled API error');
      } else {
        request.log.warn({ requestId, statusCode }, 'API request rejected');
      }
    }

    response.status(statusCode).json({
      statusCode,
      message: statusCode >= HttpStatus.INTERNAL_SERVER_ERROR
        ? 'Internal server error'
        : exception instanceof HttpException
          ? exception.message
          : 'Request failed',
      requestId,
      timestamp: new Date().toISOString(),
    });
  }
}