import type { Response } from 'express';
import { AdminAuthController } from '../admin-auth/admin-auth.controller';
import { ADMIN_SESSION_COOKIE, ADMIN_SESSION_TTL_MS, AdminAuthService } from '../admin-auth/admin-auth.service';
import type { AdminRequest } from '../admin-auth/admin-session.guard';
import { EmployeeAuthController } from '../employee-portal/employee-portal.controller';
import { EMPLOYEE_SESSION_COOKIE, EMPLOYEE_SESSION_TTL_MS, EmployeeAuthService } from '../employee-portal/employee-auth.service';
import type { EmployeeRequest } from '../employee-portal/employee-session.guard';

describe('session cookie transport', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAllowInsecureCookies = process.env.ALLOW_INSECURE_COOKIES;

  afterAll(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalAllowInsecureCookies === undefined) delete process.env.ALLOW_INSECURE_COOKIES;
    else process.env.ALLOW_INSECURE_COOKIES = originalAllowInsecureCookies;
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
    if (optIn === undefined) delete process.env.ALLOW_INSECURE_COOKIES;
    else process.env.ALLOW_INSECURE_COOKIES = optIn;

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
    const employee = new EmployeeAuthController(employeeAuth as unknown as EmployeeAuthService);
    const admin = new AdminAuthController(adminAuth as unknown as AdminAuthService);
    const response = { cookie: jest.fn(), clearCookie: jest.fn() };
    const options = { httpOnly: true, secure, sameSite: 'lax', path: '/' };

    await employee.login({ email: employeeResult.email, password: 'password' }, response as unknown as Response);
    await employee.logout({ employee: { sessionId: 'employee-session', userId: 'employee-user' } } as EmployeeRequest, response as unknown as Response);
    await admin.login({ email: adminResult.email, password: 'password' }, response as unknown as Response);
    await admin.logout({ adminSession: { sessionId: 'admin-session', user: { id: 'admin-user' } } } as AdminRequest, response as unknown as Response);

    expect(response.cookie).toHaveBeenCalledWith(EMPLOYEE_SESSION_COOKIE, employeeResult.sessionToken, { ...options, maxAge: EMPLOYEE_SESSION_TTL_MS });
    expect(response.clearCookie).toHaveBeenCalledWith(EMPLOYEE_SESSION_COOKIE, options);
    expect(response.cookie).toHaveBeenCalledWith(ADMIN_SESSION_COOKIE, adminResult.sessionToken, { ...options, maxAge: ADMIN_SESSION_TTL_MS });
    expect(response.clearCookie).toHaveBeenCalledWith(ADMIN_SESSION_COOKIE, options);
    expect(employeeAuth.revokeSession).toHaveBeenCalledWith('employee-session', 'employee-user');
    expect(adminAuth.revokeSession).toHaveBeenCalledWith('admin-session', 'admin-user');
  });
});
