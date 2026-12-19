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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PortalController = exports.EmployeeAuthController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const employee_portal_dto_1 = require("./employee-portal.dto");
const employee_auth_service_1 = require("./employee-auth.service");
const employee_session_guard_1 = require("./employee-session.guard");
const eva_service_1 = require("./eva.service");
const portal_service_1 = require("./portal.service");
const cookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
});
let EmployeeAuthController = class EmployeeAuthController {
    auth;
    constructor(auth) {
        this.auth = auth;
    }
    config() {
        return this.auth.config();
    }
    async register(body, response) {
        return this.respond(response, await this.auth.register(body.email, body.name, body.password));
    }
    async login(body, response) {
        return this.respond(response, await this.auth.loginWithPassword(body.email, body.password));
    }
    async google(body, response) {
        return this.respond(response, await this.auth.loginWithGoogle(body.credential));
    }
    async dev(body, response) {
        return this.respond(response, await this.auth.devLogin(body.email, body.name));
    }
    respond(response, result) {
        response.cookie(employee_auth_service_1.EMPLOYEE_SESSION_COOKIE, result.sessionToken, { ...cookieOptions(), maxAge: employee_auth_service_1.EMPLOYEE_SESSION_TTL_MS });
        return { csrfToken: result.csrfToken, displayName: result.displayName, email: result.email };
    }
    me(request) {
        const employee = request.employee;
        return { email: employee.email, displayName: employee.displayName, csrfToken: employee.csrfToken };
    }
    async logout(request, response) {
        const employee = request.employee;
        await this.auth.revokeSession(employee.sessionId, employee.userId);
        response.clearCookie(employee_auth_service_1.EMPLOYEE_SESSION_COOKIE, cookieOptions());
    }
};
exports.EmployeeAuthController = EmployeeAuthController;
__decorate([
    (0, common_1.Get)('config'),
    (0, swagger_1.ApiOperation)({ summary: 'Public sign-in configuration' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], EmployeeAuthController.prototype, "config", null);
__decorate([
    (0, common_1.Post)('register'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: 'Register with email and password; provisions the employee workspace' }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [employee_portal_dto_1.RegisterDto, Object]),
    __metadata("design:returntype", Promise)
], EmployeeAuthController.prototype, "register", null);
__decorate([
    (0, common_1.Post)('login'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: 'Sign in with email and password' }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [employee_portal_dto_1.PasswordLoginDto, Object]),
    __metadata("design:returntype", Promise)
], EmployeeAuthController.prototype, "login", null);
__decorate([
    (0, common_1.Post)('google'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: 'Sign in with a Google ID token; first sign-in provisions the employee workspace' }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [employee_portal_dto_1.GoogleLoginDto, Object]),
    __metadata("design:returntype", Promise)
], EmployeeAuthController.prototype, "google", null);
__decorate([
    (0, common_1.Post)('dev-login'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: 'Local-development sign-in by email (disabled unless ALLOW_DEV_LOGIN=true)' }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [employee_portal_dto_1.DevLoginDto, Object]),
    __metadata("design:returntype", Promise)
], EmployeeAuthController.prototype, "dev", null);
__decorate([
    (0, common_1.Get)('me'),
    (0, common_1.UseGuards)(employee_session_guard_1.EmployeeSessionGuard),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], EmployeeAuthController.prototype, "me", null);
__decorate([
    (0, common_1.Post)('logout'),
    (0, common_1.UseGuards)(employee_session_guard_1.EmployeeSessionGuard),
    (0, common_1.HttpCode)(common_1.HttpStatus.NO_CONTENT),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], EmployeeAuthController.prototype, "logout", null);
exports.EmployeeAuthController = EmployeeAuthController = __decorate([
    (0, swagger_1.ApiTags)('employee-auth'),
    (0, common_1.Controller)('auth'),
    __metadata("design:paramtypes", [employee_auth_service_1.EmployeeAuthService])
], EmployeeAuthController);
let PortalController = class PortalController {
    portal;
    eva;
    constructor(portal, eva) {
        this.portal = portal;
        this.eva = eva;
    }
    dashboard(request) {
        return this.portal.dashboard(request.employee.employeeId);
    }
    profile(request) {
        return this.portal.profile(request.employee.employeeId);
    }
    payslips(request) {
        return this.portal.payslips(request.employee.employeeId);
    }
    payslip(request, id) {
        return this.portal.payslip(request.employee.employeeId, id);
    }
    holidays() {
        return this.portal.holidays();
    }
    leave(request) {
        return this.portal.leave(request.employee.employeeId);
    }
    requestLeave(request, body) {
        return this.portal.requestLeave(request.employee.employeeId, body);
    }
    history(request, sessionId) {
        return this.eva.history(request.employee.employeeId, sessionId);
    }
    chat(request, body) {
        return this.eva.chat(request.employee, body.message.trim(), body.sessionId);
    }
};
exports.PortalController = PortalController;
__decorate([
    (0, common_1.Get)('dashboard'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "dashboard", null);
__decorate([
    (0, common_1.Get)('profile'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "profile", null);
__decorate([
    (0, common_1.Get)('payslips'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "payslips", null);
__decorate([
    (0, common_1.Get)('payslips/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "payslip", null);
__decorate([
    (0, common_1.Get)('holidays'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "holidays", null);
__decorate([
    (0, common_1.Get)('leave'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "leave", null);
__decorate([
    (0, common_1.Post)('leave/requests'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, employee_portal_dto_1.CreateLeaveRequestDto]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "requestLeave", null);
__decorate([
    (0, common_1.Get)('eva/history'),
    (0, swagger_1.ApiOperation)({ summary: 'Return the caller\'s own latest EVA conversation' }),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('sessionId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "history", null);
__decorate([
    (0, common_1.Post)('eva/chat'),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({ summary: 'Ask EVA; answers are grounded only in the caller\'s own data and company-wide documents' }),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, employee_portal_dto_1.EvaChatDto]),
    __metadata("design:returntype", void 0)
], PortalController.prototype, "chat", null);
exports.PortalController = PortalController = __decorate([
    (0, swagger_1.ApiTags)('employee-portal'),
    (0, common_1.Controller)('me'),
    (0, common_1.UseGuards)(employee_session_guard_1.EmployeeSessionGuard),
    __metadata("design:paramtypes", [portal_service_1.PortalService,
        eva_service_1.EvaService])
], PortalController);
//# sourceMappingURL=employee-portal.controller.js.map