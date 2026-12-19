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
exports.EmployeeAuthService = exports.csrfFor = exports.sha256 = exports.EMPLOYEE_SESSION_TTL_MS = exports.EMPLOYEE_SESSION_COOKIE = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const argon2 = __importStar(require("argon2"));
const google_auth_library_1 = require("google-auth-library");
const prisma_service_1 = require("../prisma/prisma.service");
const provisioning_service_1 = require("./provisioning.service");
exports.EMPLOYEE_SESSION_COOKIE = 'quantamsphere_session';
exports.EMPLOYEE_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const sha256 = (value) => (0, node_crypto_1.createHash)('sha256').update(value).digest('hex');
exports.sha256 = sha256;
const csrfFor = (sessionToken) => (0, exports.sha256)(`csrf:${sessionToken}`);
exports.csrfFor = csrfFor;
let EmployeeAuthService = class EmployeeAuthService {
    prisma;
    provisioning;
    googleClient = new google_auth_library_1.OAuth2Client();
    constructor(prisma, provisioning) {
        this.prisma = prisma;
        this.provisioning = provisioning;
    }
    config() {
        const googleEnabled = process.env.GOOGLE_LOGIN_ENABLED === 'true';
        return { googleClientId: googleEnabled ? process.env.GOOGLE_CLIENT_ID || null : null, devLogin: this.devLoginEnabled() };
    }
    devLoginEnabled() {
        return process.env.ALLOW_DEV_LOGIN === 'true' && process.env.NODE_ENV !== 'production';
    }
    async register(emailInput, name, password) {
        const email = emailInput.trim().toLowerCase();
        this.assertEmailAllowed(email);
        if (await this.prisma.user.findUnique({ where: { email } })) {
            throw new common_1.ConflictException('An account with this email already exists. Please sign in.');
        }
        const user = await this.prisma.user.create({
            data: { email, displayName: name.trim().slice(0, 200), passwordHash: await argon2.hash(password) },
        });
        return this.startSession(user, 'password-register');
    }
    async loginWithPassword(emailInput, password) {
        const invalid = new common_1.UnauthorizedException('Invalid email or password.');
        const email = emailInput.trim().toLowerCase();
        const user = await this.prisma.user.findUnique({ where: { email }, include: { userRoles: { include: { role: true } } } });
        if (!user?.passwordHash || user.userRoles.some(({ role }) => role.name === 'SUPER_ADMIN' || role.name === 'HR_ADMIN'))
            throw invalid;
        if (user.lockedUntil && user.lockedUntil > new Date()) {
            throw new common_1.UnauthorizedException('Too many failed attempts. Try again in a few minutes.');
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
    async loginWithGoogle(idToken) {
        const audience = process.env.GOOGLE_CLIENT_ID;
        if (process.env.GOOGLE_LOGIN_ENABLED !== 'true' || !audience)
            throw new common_1.ServiceUnavailableException('Google sign-in is not configured.');
        const payload = await this.googleClient
            .verifyIdToken({ idToken, audience })
            .then((ticket) => ticket.getPayload())
            .catch(() => undefined);
        if (!payload?.email || !payload.sub || payload.email_verified !== true) {
            throw new common_1.UnauthorizedException('Google sign-in could not be verified.');
        }
        this.assertEmailAllowed(payload.email);
        const email = payload.email.toLowerCase();
        let user = await this.prisma.user.findFirst({ where: { OR: [{ googleSubject: payload.sub }, { email }] } });
        if (user && user.googleSubject && user.googleSubject !== payload.sub) {
            throw new common_1.UnauthorizedException('Google sign-in could not be verified.');
        }
        if (!user) {
            user = await this.prisma.user.create({
                data: { email, googleSubject: payload.sub, displayName: payload.name?.slice(0, 200) || email.split('@')[0] },
            });
        }
        else if (!user.googleSubject) {
            user = await this.prisma.user.update({ where: { id: user.id }, data: { googleSubject: payload.sub } });
        }
        return this.startSession(user, 'google');
    }
    async devLogin(emailInput, name) {
        if (!this.devLoginEnabled())
            throw new common_1.ForbiddenException('Development sign-in is disabled.');
        const email = emailInput.trim().toLowerCase();
        this.assertEmailAllowed(email);
        let user = await this.prisma.user.findUnique({ where: { email } });
        if (user?.passwordHash)
            throw new common_1.ForbiddenException('Development sign-in cannot be used for administrator accounts.');
        user ??= await this.prisma.user.create({
            data: { email, displayName: name?.trim().slice(0, 200) || email.split('@')[0] },
        });
        return this.startSession(user, 'dev');
    }
    assertEmailAllowed(email) {
        const allowed = (process.env.ALLOWED_EMAIL_DOMAINS ?? '')
            .split(',')
            .map((domain) => domain.trim().toLowerCase())
            .filter(Boolean);
        if (allowed.length > 0 && !allowed.includes(email.split('@')[1]?.toLowerCase() ?? '')) {
            throw new common_1.ForbiddenException('This email domain is not allowed to sign in.');
        }
    }
    async startSession(user, method) {
        if (user.status !== 'ACTIVE')
            throw new common_1.UnauthorizedException('This account is not active.');
        const employee = await this.provisioning.provision(user);
        const sessionToken = (0, node_crypto_1.randomBytes)(32).toString('base64url');
        await this.prisma.$transaction([
            this.prisma.authSession.create({
                data: {
                    userId: user.id,
                    tokenHash: (0, exports.sha256)(sessionToken),
                    csrfHash: (0, exports.sha256)((0, exports.csrfFor)(sessionToken)),
                    expiresAt: new Date(Date.now() + exports.EMPLOYEE_SESSION_TTL_MS),
                },
            }),
            this.prisma.auditLog.create({
                data: { actorUserId: user.id, action: 'EMPLOYEE_LOGIN_SUCCEEDED', entityType: 'user', entityId: user.id, metadata: { method } },
            }),
        ]);
        return { sessionToken, csrfToken: (0, exports.csrfFor)(sessionToken), employeeId: employee.id, displayName: user.displayName, email: user.email };
    }
    async revokeSession(sessionId, userId) {
        await this.prisma.authSession.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
};
exports.EmployeeAuthService = EmployeeAuthService;
exports.EmployeeAuthService = EmployeeAuthService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        provisioning_service_1.ProvisioningService])
], EmployeeAuthService);
//# sourceMappingURL=employee-auth.service.js.map