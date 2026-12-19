import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { sessionCookieOptions } from '../platform/session-cookie';
import { CreateLeaveRequestDto, DevLoginDto, EvaChatDto, GoogleLoginDto, PasswordLoginDto, RegisterDto } from './employee-portal.dto';
import { EMPLOYEE_SESSION_COOKIE, EMPLOYEE_SESSION_TTL_MS, EmployeeAuthService } from './employee-auth.service';
import { EmployeeSessionGuard } from './employee-session.guard';
import type { EmployeeRequest } from './employee-session.guard';
import { EvaService } from './eva.service';
import { PortalService } from './portal.service';

@ApiTags('employee-auth')
@Controller('auth')
export class EmployeeAuthController {
  constructor(private readonly auth: EmployeeAuthService) {}

  @Get('config')
  @ApiOperation({ summary: 'Public sign-in configuration' })
  config() {
    return this.auth.config();
  }

  @Post('register')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Register with email and password; provisions the employee workspace' })
  async register(@Body() body: RegisterDto, @Res({ passthrough: true }) response: Response) {
    return this.respond(response, await this.auth.register(body.email, body.name, body.password));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(@Body() body: PasswordLoginDto, @Res({ passthrough: true }) response: Response) {
    return this.respond(response, await this.auth.loginWithPassword(body.email, body.password));
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with a Google ID token; first sign-in provisions the employee workspace' })
  async google(@Body() body: GoogleLoginDto, @Res({ passthrough: true }) response: Response) {
    return this.respond(response, await this.auth.loginWithGoogle(body.credential));
  }

  @Post('dev-login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Local-development sign-in by email (disabled unless ALLOW_DEV_LOGIN=true)' })
  async dev(@Body() body: DevLoginDto, @Res({ passthrough: true }) response: Response) {
    return this.respond(response, await this.auth.devLogin(body.email, body.name));
  }

  private respond(response: Response, result: Awaited<ReturnType<EmployeeAuthService['devLogin']>>) {
    response.cookie(EMPLOYEE_SESSION_COOKIE, result.sessionToken, { ...sessionCookieOptions(), maxAge: EMPLOYEE_SESSION_TTL_MS });
    return { csrfToken: result.csrfToken, displayName: result.displayName, email: result.email };
  }

  @Get('me')
  @UseGuards(EmployeeSessionGuard)
  me(@Req() request: EmployeeRequest) {
    const employee = request.employee!;
    return { email: employee.email, displayName: employee.displayName, csrfToken: employee.csrfToken };
  }

  @Post('logout')
  @UseGuards(EmployeeSessionGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: EmployeeRequest, @Res({ passthrough: true }) response: Response): Promise<void> {
    const employee = request.employee!;
    await this.auth.revokeSession(employee.sessionId, employee.userId);
    response.clearCookie(EMPLOYEE_SESSION_COOKIE, sessionCookieOptions());
  }
}

@ApiTags('employee-portal')
@Controller('me')
@UseGuards(EmployeeSessionGuard)
export class PortalController {
  constructor(
    private readonly portal: PortalService,
    private readonly eva: EvaService,
  ) {}

  @Get('dashboard')
  dashboard(@Req() request: EmployeeRequest) {
    return this.portal.dashboard(request.employee!.employeeId);
  }

  @Get('profile')
  profile(@Req() request: EmployeeRequest) {
    return this.portal.profile(request.employee!.employeeId);
  }

  @Get('payslips')
  payslips(@Req() request: EmployeeRequest) {
    return this.portal.payslips(request.employee!.employeeId);
  }

  @Get('payslips/:id')
  payslip(@Req() request: EmployeeRequest, @Param('id') id: string) {
    return this.portal.payslip(request.employee!.employeeId, id);
  }

  @Get('holidays')
  holidays() {
    return this.portal.holidays();
  }

  @Get('leave')
  leave(@Req() request: EmployeeRequest) {
    return this.portal.leave(request.employee!.employeeId);
  }

  @Post('leave/requests')
  requestLeave(@Req() request: EmployeeRequest, @Body() body: CreateLeaveRequestDto) {
    return this.portal.requestLeave(request.employee!.employeeId, body);
  }

  @Get('eva/history')
  @ApiOperation({ summary: 'Return the caller\'s own latest EVA conversation' })
  history(@Req() request: EmployeeRequest, @Query('sessionId') sessionId?: string) {
    return this.eva.history(request.employee!.employeeId, sessionId);
  }

  @Post('eva/chat')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask EVA; answers are grounded only in the caller\'s own data and company-wide documents' })
  chat(@Req() request: EmployeeRequest, @Body() body: EvaChatDto) {
    return this.eva.chat(request.employee!, body.message.trim(), body.sessionId);
  }
}
