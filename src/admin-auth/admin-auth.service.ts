import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';

export const ADMIN_SESSION_COOKIE = 'quantamsphere_admin_session';
export const ADMIN_SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class AdminAuthService {
  constructor(private readonly prisma: PrismaService) {}

  async login(emailInput: string, password: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user || user.status !== 'ACTIVE' || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const lockedUntil = user.lockedUntil;
    if (lockedUntil && lockedUntil.getTime() > Date.now()) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const passwordMatches = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!passwordMatches) {
      const failedUser = await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      if (failedUser.failedLoginCount >= MAX_FAILED_LOGINS) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { lockedUntil: new Date(Date.now() + LOCKOUT_MS) },
        });
      }
      throw new UnauthorizedException('Invalid email or password.');
    }

    const adminRole = user.userRoles.find(({ role }) =>
      role.name === 'SUPER_ADMIN' || role.name === 'HR_ADMIN',
    );
    if (!adminRole) throw new UnauthorizedException('Invalid email or password.');

    const sessionToken = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_MS);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      }),
      this.prisma.authSession.create({
        data: {
          userId: user.id,
          tokenHash: digest(sessionToken),
          csrfHash: digest(csrfToken),
          expiresAt,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: 'ADMIN_LOGIN_SUCCEEDED',
          entityType: 'user',
          entityId: user.id,
          metadata: { role: adminRole.role.name },
        },
      }),
    ]);

    return {
      sessionToken,
      csrfToken,
      mustChangePassword: user.mustChangePassword,
      displayName: user.displayName,
      email: user.email,
      role: adminRole.role.name,
      expiresAt,
    };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.passwordHash || !(await argon2.verify(user.passwordHash, currentPassword).catch(() => false))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    if (currentPassword === newPassword) {
      throw new ConflictException('Choose a different password.');
    }

    const passwordHash = await argon2.hash(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
      }),
      this.prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: 'ADMIN_PASSWORD_CHANGED',
          entityType: 'user',
          entityId: user.id,
          metadata: {},
        },
      }),
    ]);
  }

  async revokeSession(sessionId: string, userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.authSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'ADMIN_LOGOUT',
          entityType: 'auth_session',
          entityId: sessionId,
          metadata: {},
        },
      }),
    ]);
  }
}