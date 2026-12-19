"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EmployeePortalModule = void 0;
const common_1 = require("@nestjs/common");
const employee_auth_service_1 = require("./employee-auth.service");
const employee_portal_controller_1 = require("./employee-portal.controller");
const employee_session_guard_1 = require("./employee-session.guard");
const eva_service_1 = require("./eva.service");
const knowledge_service_1 = require("./knowledge.service");
const portal_service_1 = require("./portal.service");
const provisioning_service_1 = require("./provisioning.service");
let EmployeePortalModule = class EmployeePortalModule {
};
exports.EmployeePortalModule = EmployeePortalModule;
exports.EmployeePortalModule = EmployeePortalModule = __decorate([
    (0, common_1.Module)({
        controllers: [employee_portal_controller_1.EmployeeAuthController, employee_portal_controller_1.PortalController],
        providers: [employee_auth_service_1.EmployeeAuthService, employee_session_guard_1.EmployeeSessionGuard, eva_service_1.EvaService, knowledge_service_1.KnowledgeService, portal_service_1.PortalService, provisioning_service_1.ProvisioningService],
    })
], EmployeePortalModule);
//# sourceMappingURL=employee-portal.module.js.map