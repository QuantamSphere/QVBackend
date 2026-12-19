import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { EmployeePortalModule } from '../employee-portal/employee-portal.module';
import { HealthModule } from '../health/health.module';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        redact: ['req.headers.authorization', 'req.headers.cookie'],
      },
    }),
    PrismaModule,
    HealthModule,
    AdminAuthModule,
    EmployeePortalModule,
  ],
})
export class AppModule {}