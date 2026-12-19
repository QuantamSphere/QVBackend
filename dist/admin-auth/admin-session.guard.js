"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminSessionGuard = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../prisma/prisma.service");
const admin_auth_service_1 = require("./admin-auth.service");
function cookieValue(cookieHeader, targetName) {
    if (!cookieHeader)
        return undefined;
    for (const part of cookieHeader.split(';')) {
        const separator = part.indexOf('=');
        if (separator < 0)
            continue;
        if (part.slice(0, separator).trim() === targetName) {
            return decodeURIComponent(part.slice(separator + 1).trim());
        }
    }
    return undefined;
}
function hashesMatch(left, right) {
    const leftBuffer = Buffer.from(left, 'hex');
    const rightBuffer = Buffer.from(right, 'hex');
    return leftBuffer.length === rightBuffer.length && (0, node_crypto_1.timingSafeEqual)(leftBuffer, rightBuffer);
}
let AdminSessionGuard = class AdminSessionGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        const request = context.switchToHttp().getRequest();
        const rawToken = cookieValue(request.headers.cookie, admin_auth_service_1.ADMIN_SESSION_COOKIE);
        if (!rawToken)
            throw new common_1.UnauthorizedException('Administrator sign-in is required.');
        const session = await this.prisma.authSession.findUnique({
            where: { tokenHash: (0, admin_auth_service_1.digest)(rawToken) },
            include: { user: { include: { userRoles: { include: { role: true } } } } },
        });
        if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() || session.user.status !== 'ACTIVE') {
            throw new common_1.UnauthorizedException('Administrator session is invalid or expired.');
        }
        const adminRole = session.user.userRoles.find(({ role }) => role.name === 'SUPER_ADMIN' || role.name === 'HR_ADMIN');
        if (!adminRole)
            throw new common_1.UnauthorizedException('Administrator access is required.');
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) {
            const csrfToken = request.header('x-csrf-token') ?? '';
            if (!csrfToken || !hashesMatch(session.csrfHash, (0, admin_auth_service_1.digest)(csrfToken))) {
                throw new common_1.ForbiddenException('CSRF token is missing or invalid.');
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
};
exports.AdminSessionGuard = AdminSessionGuard;
exports.AdminSessionGuard = AdminSessionGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], AdminSessionGuard);
//# sourceMappingURL=admin-session.guard.js.map