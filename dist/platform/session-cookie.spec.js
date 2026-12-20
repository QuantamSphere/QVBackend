"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const admin_auth_controller_1 = require("../admin-auth/admin-auth.controller");
const admin_auth_service_1 = require("../admin-auth/admin-auth.service");
const employee_portal_controller_1 = require("../employee-portal/employee-portal.controller");
const employee_auth_service_1 = require("../employee-portal/employee-auth.service");
describe('session cookie transport', () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalAllowInsecureCookies = process.env.ALLOW_INSECURE_COOKIES;
    afterAll(() => {
        if (originalNodeEnv === undefined)
            delete process.env.NODE_ENV;
        else
            process.env.NODE_ENV = originalNodeEnv;
        if (originalAllowInsecureCookies === undefined)
            delete process.env.ALLOW_INSECURE_COOKIES;
        else
            process.env.ALLOW_INSECURE_COOKIES = originalAllowInsecureCookies;
    });
    it.each([
        ['production', undefined, true],
        ['production', 'false', true],
        ['production', 'TRUE', true],
        ['production', 'true', false],
        ['development', undefined, false],
        ['development', 'true', false],
    ])('uses the expected options in %s with opt-in %s', async (nodeEnv, optIn, secure) => {
        process.env.NODE_ENV = nodeEnv;
        if (optIn === undefined)
            delete process.env.ALLOW_INSECURE_COOKIES;
        else
            process.env.ALLOW_INSECURE_COOKIES = optIn;
        const employeeResult = { sessionToken: 'employee-token', csrfToken: 'csrf', displayName: 'Employee', email: 'employee@example.com' };
        const employeeAuth = {
            loginWithPassword: jest.fn().mockResolvedValue(employeeResult),
            revokeSession: jest.fn().mockResolvedValue(undefined),
        };
        const adminResult = { sessionToken: 'admin-token', csrfToken: 'csrf', displayName: 'Admin', email: 'admin@example.com', role: 'HR_ADMIN', mustChangePassword: false };
        const adminAuth = {
            login: jest.fn().mockResolvedValue(adminResult),
            revokeSession: jest.fn().mockResolvedValue(undefined),
        };
        const employee = new employee_portal_controller_1.EmployeeAuthController(employeeAuth);
        const admin = new admin_auth_controller_1.AdminAuthController(adminAuth);
        const response = { cookie: jest.fn(), clearCookie: jest.fn() };
        const options = { httpOnly: true, secure, sameSite: 'lax', path: '/' };
        await employee.login({ email: employeeResult.email, password: 'password' }, response);
        await employee.logout({ employee: { sessionId: 'employee-session', userId: 'employee-user' } }, response);
        await admin.login({ email: adminResult.email, password: 'password' }, response);
        await admin.logout({ adminSession: { sessionId: 'admin-session', user: { id: 'admin-user' } } }, response);
        expect(response.cookie).toHaveBeenCalledWith(employee_auth_service_1.EMPLOYEE_SESSION_COOKIE, employeeResult.sessionToken, { ...options, maxAge: employee_auth_service_1.EMPLOYEE_SESSION_TTL_MS });
        expect(response.clearCookie).toHaveBeenCalledWith(employee_auth_service_1.EMPLOYEE_SESSION_COOKIE, options);
        expect(response.cookie).toHaveBeenCalledWith(admin_auth_service_1.ADMIN_SESSION_COOKIE, adminResult.sessionToken, { ...options, maxAge: admin_auth_service_1.ADMIN_SESSION_TTL_MS });
        expect(response.clearCookie).toHaveBeenCalledWith(admin_auth_service_1.ADMIN_SESSION_COOKIE, options);
        expect(employeeAuth.revokeSession).toHaveBeenCalledWith('employee-session', 'employee-user');
        expect(adminAuth.revokeSession).toHaveBeenCalledWith('admin-session', 'admin-user');
    });
});
//# sourceMappingURL=session-cookie.spec.js.map