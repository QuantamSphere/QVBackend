import { ConflictException, ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { OAuth2Client } from 'google-auth-library';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProvisioningService } from './provisioning.service';

export const EMPLOYEE_SESSION_COOKIE = 'quantamsphere_session';
export const EMPLOYEE_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
export const csrfFor = (sessionToken: string): string => sha256(`csrf:${sessionToken}`);

@Injectable()
export class EmployeeAuthService {
  private readonly googleClient = new OAuth2Client();

  constructor(
    private readonly prisma: PrismaService,
    private readonly provisioning: ProvisioningService,
  ) {}

  config(): { googleClientId: string | null; devLogin: boolean } {
    const googleEnabled = process.env.GOOGLE_LOGIN_ENABLED === 'true';
    return { googleClientId: googleEnabled ? process.env.GOOGLE_CLIENT_ID || null : null, devLogin: this.devLoginEnabled() };
  }

  private devLoginEnabled(): boolean {
    return process.env.ALLOW_DEV_LOGIN === 'true' && process.env.NODE_ENV !== 'production';
  }

  async register(emailInput: string, name: string, password: string) {
    const email = emailInput.trim().toLowerCase();
    this.assertEmailAllowed(email);
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('An account with this email already exists. Please sign in.');
    }
    const user = await this.prisma.user.create({
      data: { email, displayName: name.trim().slice(0, 200), passwordHash: await argon2.hash(password) },
    });
    return this.startSession(user, 'password-register');
  }

  async loginWithPassword(emailInput: string, password: string) {
    const invalid = new UnauthorizedException('Invalid email or password.');
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email }, include: { userRoles: { include: { role: true } } } });
    if (!user?.passwordHash || user.userRoles.some(({ role }) => role.name === 'SUPER_ADMIN' || role.name === 'HR_ADMIN')) throw invalid;
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Too many failed attempts. Try again in a few minutes.');
    }
    if (!(await argon2.verify(user.passwordHash, password).catch(() => false))) {
      const failed = user.failedLoginCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: failed >= 5 ? 0 : failed, lockedUntil: failed >= 5 ? new Date(Date.now() + 10 * 60_000) : null },
      });
      throw invalid;
    }
    if (user.failedLoginCount > 0 || user.lockedUntil) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }
    return this.startSession(user, 'password');
  }

  async loginWithGoogle(idToken: string) {
    const audience = process.env.GOOGLE_CLIENT_ID;
    if (process.env.GOOGLE_LOGIN_ENABLED !== 'true' || !audience) throw new ServiceUnavailableException('Google sign-in is not configured.');
    const payload = await this.googleClient
      .verifyIdToken({ idToken, audience })
      .then((ticket) => ticket.getPayload())
      .catch(() => undefined);
    if (!payload?.email || !payload.sub || payload.email_verified !== true) {
      throw new UnauthorizedException('Google sign-in could not be verified.');
    }
    this.assertEmailAllowed(payload.email);
    const email = payload.email.toLowerCase();

    let user = await this.prisma.user.findFirst({ where: { OR: [{ googleSubject: payload.sub }, { email }] } });
    if (user && user.googleSubject && user.googleSubject !== payload.sub) {
      throw new UnauthorizedException('Google sign-in could not be verified.');
    }
    if (!user) {
      user = await this.prisma.user.create({
        data: { email, googleSubject: payload.sub, displayName: payload.name?.slice(0, 200) || email.split('@')[0]! },
      });
    } else if (!user.googleSubject) {
      user = await this.prisma.user.update({ where: { id: user.id }, data: { googleSubject: payload.sub } });
    }
    return this.startSession(user, 'google');
  }

  async devLogin(emailInput: string, name?: string) {
    if (!this.devLoginEnabled()) throw new ForbiddenException('Development sign-in is disabled.');
    const email = emailInput.trim().toLowerCase();
    this.assertEmailAllowed(email);
    let user = await this.prisma.user.findUnique({ where: { email } });
    if (user?.passwordHash) throw new ForbiddenException('Development sign-in cannot be used for administrator accounts.');
    user ??= await this.prisma.user.create({
      data: { email, displayName: name?.trim().slice(0, 200) || email.split('@')[0]! },
    });
    return this.startSession(user, 'dev');
  }

  private assertEmailAllowed(email: string): void {
    const allowed = (process.env.ALLOWED_EMAIL_DOMAINS ?? '')
      .split(',')
      .map((domain) => domain.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(email.split('@')[1]?.toLowerCase() ?? '')) {
      throw new ForbiddenException('This email domain is not allowed to sign in.');
    }
  }

  private async startSession(user: User, method: string) {
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('This account is not active.');
    const employee = await this.provisioning.provision(user);
    const sessionToken = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.authSession.create({
        data: {
          userId: user.id,
          tokenHash: sha256(sessionToken),
          csrfHash: sha256(csrfFor(sessionToken)),
          expiresAt: new Date(Date.now() + EMPLOYEE_SESSION_TTL_MS),
        },
      }),
      this.prisma.auditLog.create({
        data: { actorUserId: user.id, action: 'EMPLOYEE_LOGIN_SUCCEEDED', entityType: 'user', entityId: user.id, metadata: { method } },
      }),
    ]);
    return { sessionToken, csrfToken: csrfFor(sessionToken), employeeId: employee.id, displayName: user.displayName, email: user.email };
  }

  async revokeSession(sessionId: string, userId: string): Promise<void> {
    await this.prisma.authSession.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
