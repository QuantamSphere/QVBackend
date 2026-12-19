"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminAuthService = exports.ADMIN_SESSION_TTL_MS = exports.ADMIN_SESSION_COOKIE = void 0;
exports.digest = digest;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const argon2 = __importStar(require("argon2"));
const prisma_service_1 = require("../prisma/prisma.service");
exports.ADMIN_SESSION_COOKIE = 'quantamsphere_admin_session';
exports.ADMIN_SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
function digest(value) {
    return (0, node_crypto_1.createHash)('sha256').update(value).digest('hex');
}
let AdminAuthService = class AdminAuthService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async login(emailInput, password) {
        const email = emailInput.trim().toLowerCase();
        const user = await this.prisma.user.findUnique({
            where: { email },
            include: { userRoles: { include: { role: true } } },
        });
        if (!user || user.status !== 'ACTIVE' || !user.passwordHash) {
            throw new common_1.UnauthorizedException('Invalid email or password.');
        }
        const lockedUntil = user.lockedUntil;
        if (lockedUntil && lockedUntil.getTime() > Date.now()) {
            throw new common_1.UnauthorizedException('Invalid email or password.');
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
            throw new common_1.UnauthorizedException('Invalid email or password.');
        }
        const adminRole = user.userRoles.find(({ role }) => role.name === 'SUPER_ADMIN' || role.name === 'HR_ADMIN');
        if (!adminRole)
            throw new common_1.UnauthorizedException('Invalid email or password.');
        const sessionToken = (0, node_crypto_1.randomBytes)(32).toString('base64url');
        const csrfToken = (0, node_crypto_1.randomBytes)(32).toString('base64url');
        const expiresAt = new Date(Date.now() + exports.ADMIN_SESSION_TTL_MS);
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
    async changePassword(userId, currentPassword, newPassword) {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user || !user.passwordHash || !(await argon2.verify(user.passwordHash, currentPassword).catch(() => false))) {
            throw new common_1.UnauthorizedException('Current password is incorrect.');
        }
        if (currentPassword === newPassword) {
            throw new common_1.ConflictException('Choose a different password.');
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
    async revokeSession(sessionId, userId) {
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
};
exports.AdminAuthService = AdminAuthService;
exports.AdminAuthService = AdminAuthService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], AdminAuthService);
//# sourceMappingURL=admin-auth.service.js.map