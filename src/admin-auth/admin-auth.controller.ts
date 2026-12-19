import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { sessionCookieOptions } from '../platform/session-cookie';
import { AdminLoginDto, ChangeAdminPasswordDto } from './admin-auth.dto';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_MS,
  AdminAuthService,
} from './admin-auth.service';
import { AdminSessionGuard } from './admin-session.guard';
import type { AdminRequest } from './admin-session.guard';

@ApiTags('admin-auth')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly adminAuth: AdminAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in a provisioned HR administrator' })
  async login(
    @Body() payload: AdminLoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ csrfToken: string; mustChangePassword: boolean; displayName: string; email: string; role: string }> {
    const result = await this.adminAuth.login(payload.email, payload.password);
    response.cookie(ADMIN_SESSION_COOKIE, result.sessionToken, {
      ...sessionCookieOptions(),
      maxAge: ADMIN_SESSION_TTL_MS,
    });
    return {
      csrfToken: result.csrfToken,
      mustChangePassword: result.mustChangePassword,
      displayName: result.displayName,
      email: result.email,
      role: result.role,
    };
  }

  @Get('me')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'Return the authenticated administrator identity' })
  me(@Req() request: AdminRequest): AdminSessionContextResponse {
    const session = request.adminSession!;
    return {
      email: session.user.email,
      displayName: session.user.displayName,
      role: session.user.role,
      mustChangePassword: session.user.mustChangePassword,
    };
  }

  @Post('change-password')
  @UseGuards(AdminSessionGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change the administrator password, including first-login rotation' })
  async changePassword(@Req() request: AdminRequest, @Body() payload: ChangeAdminPasswordDto): Promise<void> {
    await this.adminAuth.changePassword(
      request.adminSession!.user.id,
      payload.currentPassword,
      payload.newPassword,
    );
  }

  @Post('logout')
  @UseGuards(AdminSessionGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the current administrator session' })
  async logout(
    @Req() request: AdminRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const session = request.adminSession!;
    await this.adminAuth.revokeSession(session.sessionId, session.user.id);
    response.clearCookie(ADMIN_SESSION_COOKIE, sessionCookieOptions());
  }
}

type AdminSessionContextResponse = {
  email: string;
  displayName: string;
  role: string;
  mustChangePassword: boolean;
};