import { Module } from '@nestjs/common';
import { EmployeeAuthService } from './employee-auth.service';
import { EmployeeAuthController, PortalController } from './employee-portal.controller';
import { EmployeeSessionGuard } from './employee-session.guard';
import { EvaService } from './eva.service';
import { KnowledgeService } from './knowledge.service';
import { PortalService } from './portal.service';
import { ProvisioningService } from './provisioning.service';

@Module({
  controllers: [EmployeeAuthController, PortalController],
  providers: [EmployeeAuthService, EmployeeSessionGuard, EvaService, KnowledgeService, PortalService, ProvisioningService],
})
export class EmployeePortalModule {}
