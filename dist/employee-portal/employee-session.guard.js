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
exports.EmployeeSessionGuard = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../prisma/prisma.service");
const employee_auth_service_1 = require("./employee-auth.service");
function cookieValue(header, name) {
    for (const part of header?.split(';') ?? []) {
        const separator = part.indexOf('=');
        if (separator > 0 && part.slice(0, separator).trim() === name) {
            return decodeURIComponent(part.slice(separator + 1).trim());
        }
    }
    return undefined;
}
let EmployeeSessionGuard = class EmployeeSessionGuard {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async canActivate(context) {
        const request = context.switchToHttp().getRequest();
        const rawToken = cookieValue(request.headers.cookie, employee_auth_service_1.EMPLOYEE_SESSION_COOKIE);
        if (!rawToken)
            throw new common_1.UnauthorizedException('Sign-in is required.');
        const session = await this.prisma.authSession.findUnique({
            where: { tokenHash: (0, employee_auth_service_1.sha256)(rawToken) },
            include: { user: { include: { employee: true } } },
        });
        const employee = session?.user.employee;
        if (!session || !employee || session.revokedAt || session.expiresAt.getTime() <= Date.now() || session.user.status !== 'ACTIVE') {
            throw new common_1.UnauthorizedException('Your session is invalid or has expired.');
        }
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) {
            const supplied = Buffer.from((0, employee_auth_service_1.sha256)(request.header('x-csrf-token') ?? ''), 'hex');
            const expected = Buffer.from(session.csrfHash, 'hex');
            if (supplied.length !== expected.length || !(0, node_crypto_1.timingSafeEqual)(supplied, expected)) {
                throw new common_1.ForbiddenException('CSRF token is missing or invalid.');
            }
        }
        request.employee = {
            sessionId: session.id,
            csrfToken: (0, employee_auth_service_1.csrfFor)(rawToken),
            userId: session.user.id,
            employeeId: employee.id,
            email: session.user.email,
            displayName: session.user.displayName,
        };
        return true;
    }
};
exports.EmployeeSessionGuard = EmployeeSessionGuard;
exports.EmployeeSessionGuard = EmployeeSessionGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], EmployeeSessionGuard);
//# sourceMappingURL=employee-session.guard.js.map