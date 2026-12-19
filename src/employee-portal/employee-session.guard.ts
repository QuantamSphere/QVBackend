import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { csrfFor, EMPLOYEE_SESSION_COOKIE, sha256 } from './employee-auth.service';

export type EmployeeContext = {
  sessionId: string;
  csrfToken: string;
  userId: string;
  employeeId: string;
  email: string;
  displayName: string;
};

export type EmployeeRequest = Request & { employee?: EmployeeContext };

function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }
  return undefined;
}

@Injectable()
export class EmployeeSessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<EmployeeRequest>();
    const rawToken = cookieValue(request.headers.cookie, EMPLOYEE_SESSION_COOKIE);
    if (!rawToken) throw new UnauthorizedException('Sign-in is required.');

    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: sha256(rawToken) },
      include: { user: { include: { employee: true } } },
    });
    const employee = session?.user.employee;
    if (!session || !employee || session.revokedAt || session.expiresAt.getTime() <= Date.now() || session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Your session is invalid or has expired.');
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) {
      const supplied = Buffer.from(sha256(request.header('x-csrf-token') ?? ''), 'hex');
      const expected = Buffer.from(session.csrfHash, 'hex');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        throw new ForbiddenException('CSRF token is missing or invalid.');
      }
    }

    request.employee = {
      sessionId: session.id,
      csrfToken: csrfFor(rawToken),
      userId: session.user.id,
      employeeId: employee.id,
      email: session.user.email,
      displayName: session.user.displayName,
    };
    return true;
  }
}
