import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_SESSION_COOKIE, digest } from './admin-auth.service';

export type AdminSessionContext = {
  sessionId: string;
  csrfToken: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    mustChangePassword: boolean;
    role: string;
  };
};

export type AdminRequest = Request & { adminSession?: AdminSessionContext };

function cookieValue(cookieHeader: string | undefined, targetName: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === targetName) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }
  return undefined;
}

function hashesMatch(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const rawToken = cookieValue(request.headers.cookie, ADMIN_SESSION_COOKIE);
    if (!rawToken) throw new UnauthorizedException('Administrator sign-in is required.');

    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: digest(rawToken) },
      include: { user: { include: { userRoles: { include: { role: true } } } } },
    });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() || session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Administrator session is invalid or expired.');
    }

    const adminRole = session.user.userRoles.find(({ role }) =>
      role.name === 'SUPER_ADMIN' || role.name === 'HR_ADMIN',
    );
    if (!adminRole) throw new UnauthorizedException('Administrator access is required.');

    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) {
      const csrfToken = request.header('x-csrf-token') ?? '';
      if (!csrfToken || !hashesMatch(session.csrfHash, digest(csrfToken))) {
        throw new ForbiddenException('CSRF token is missing or invalid.');
      }
    }

    request.adminSession = {
      sessionId: session.id,
      csrfToken: '',
      user: {
        id: session.user.id,
        email: session.user.email,
        displayName: session.user.displayName,
        mustChangePassword: session.user.mustChangePassword,
        role: adminRole.role.name,
      },
    };
    return true;
  }
}