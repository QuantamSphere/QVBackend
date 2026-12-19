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
exports.ProvisioningService = exports.HOLIDAY_LOCATION = void 0;
exports.simulationYear = simulationYear;
exports.utcDate = utcDate;
exports.asOfDate = asOfDate;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../prisma/prisma.service");
const company_data_1 = require("./company-data");
const knowledge_service_1 = require("./knowledge.service");
const payroll_calculator_1 = require("./payroll-calculator");
exports.HOLIDAY_LOCATION = 'Company';
function simulationYear() {
    return Number(process.env.SIMULATION_YEAR ?? 2026);
}
function utcDate(year, month, day) {
    return new Date(Date.UTC(year, month - 1, day));
}
// Last simulated day: today when inside the simulation year, otherwise the year boundary.
function asOfDate(year = simulationYear(), now = new Date()) {
    const today = utcDate(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
    if (now.getUTCFullYear() === year)
        return today;
    return now.getUTCFullYear() > year ? utcDate(year, 12, 31) : utcDate(year, 1, 0);
}
function seededRandom(seed) {
    let state = (0, node_crypto_1.createHash)('sha256').update(seed).digest().readUInt32LE(0);
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const pick = (items, random) => items[Math.floor(random() * items.length)];
let ProvisioningService = class ProvisioningService {
    prisma;
    knowledge;
    companyReady = false;
    constructor(prisma, knowledge) {
        this.prisma = prisma;
        this.knowledge = knowledge;
    }
    async onModuleInit() {
        await this.ensureCompanyData().catch(() => undefined);
    }
    async ensureCompanyData() {
        if (this.companyReady)
            return;
        const year = simulationYear();
        await this.prisma.holiday.createMany({
            data: company_data_1.COMPANY_HOLIDAYS.map((holiday) => ({
                holidayDate: utcDate(year, holiday.month, holiday.day),
                name: holiday.name,
                location: exports.HOLIDAY_LOCATION,
                optional: holiday.optional ?? false,
            })),
            skipDuplicates: true,
        });
        for (const policy of company_data_1.LEAVE_POLICIES) {
            await this.prisma.leavePolicy.upsert({
                where: { leaveType_year: { leaveType: policy.leaveType, year } },
                update: {},
                create: { leaveType: policy.leaveType, year, annualEntitlement: policy.days },
            });
        }
        await this.knowledge.indexCompany();
        this.companyReady = true;
    }
    /** Idempotently creates the employee record and the full simulated year for a first-time user. */
    async provision(user) {
        await this.ensureCompanyData();
        let employee = await this.prisma.employee.findUnique({ where: { userId: user.id } });
        if (!employee)
            employee = await this.createEmployee(user);
        const payrollCount = await this.prisma.payrollRecord.count({ where: { employeeId: employee.id } });
        if (payrollCount < 12) {
            await this.generateYear(employee, user);
            await this.knowledge.indexEmployee(employee.id);
        }
        else if ((await this.knowledge.employeeChunkCount(employee.id)) === 0) {
            await this.knowledge.indexEmployee(employee.id);
        }
        return employee;
    }
    async createEmployee(user) {
        const random = seededRandom(`employee:${user.email}`);
        const option = pick(company_data_1.DEPARTMENT_OPTIONS, random);
        const designationName = pick(option.designations, random);
        const department = await this.prisma.department.upsert({
            where: { name: option.department },
            update: {},
            create: { name: option.department },
        });
        const designation = await this.prisma.designation.upsert({
            where: { departmentId_name: { departmentId: department.id, name: designationName } },
            update: {},
            create: { departmentId: department.id, name: designationName },
        });
        const joiningDate = utcDate(2022 + Math.floor(random() * 4), 1 + Math.floor(random() * 12), 1 + Math.floor(random() * 28));
        const location = pick(['Bengaluru', 'Hyderabad', 'Pune', 'Chennai', 'Mumbai'], random);
        const employeeRole = await this.prisma.role.findUnique({ where: { name: 'EMPLOYEE' } });
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const sequence = (await this.prisma.employee.count()) + 1001 + attempt;
            try {
                return await this.prisma.employee.create({
                    data: {
                        userId: user.id,
                        employeeNumber: `QS${sequence}`,
                        departmentId: department.id,
                        designationId: designation.id,
                        joiningDate,
                        employmentType: 'Full-time',
                        workLocation: location,
                        recordSource: 'SIMULATED',
                        simulationYear: simulationYear(),
                    },
                });
            }
            catch (error) {
                const code = error.code;
                const existing = await this.prisma.employee.findUnique({ where: { userId: user.id } });
                if (existing)
                    return existing;
                if (code !== 'P2002' || attempt === 4)
                    throw error;
            }
            finally {
                if (employeeRole) {
                    await this.prisma.userRole.createMany({
                        data: [{ userId: user.id, roleId: employeeRole.id }],
                        skipDuplicates: true,
                    });
                }
            }
        }
        throw new Error('Unable to allocate an employee number.');
    }
    async generateYear(employee, user) {
        const year = simulationYear();
        const asOf = asOfDate(year);
        const random = seededRandom(`year:${user.email}:${year}`);
        const annualCtc = Math.round((600_000 + random() * 1_800_000) / 10_000) * 10_000;
        const payslip = (0, payroll_calculator_1.calculateMonthlyPayslip)(annualCtc);
        await this.prisma.compensationHistory.upsert({
            where: { employeeId_effectiveDate: { employeeId: employee.id, effectiveDate: utcDate(year, 1, 1) } },
            update: {},
            create: {
                employeeId: employee.id,
                effectiveDate: utcDate(year, 1, 1),
                annualCtc,
                monthlyGross: payslip.grossSalary,
                salaryComponents: payslip,
                recordSource: 'SIMULATED',
            },
        });
        const currentMonth = asOf.getUTCFullYear() === year ? asOf.getUTCMonth() + 1 : asOf.getUTCFullYear() > year ? 13 : 0;
        for (let month = 1; month <= 12; month += 1) {
            const periodStart = utcDate(year, month, 1);
            const status = month < currentMonth ? 'PAID' : month === currentMonth ? 'GENERATED' : 'PROJECTED';
            const source = status === 'PROJECTED' ? 'PROJECTED' : 'SIMULATED';
            const run = await this.prisma.payrollRun.upsert({
                where: { periodStart },
                update: {},
                create: { periodStart, status, recordSource: source, processedAt: status === 'PAID' ? new Date(Date.UTC(year, month, 0)) : null },
            });
            await this.prisma.payrollRecord.upsert({
                where: { employeeId_periodStart: { employeeId: employee.id, periodStart } },
                update: {},
                create: { payrollRunId: run.id, employeeId: employee.id, periodStart, ...payslip, status, recordSource: source },
            });
        }
        const holidays = await this.prisma.holiday.findMany({ where: { location: exports.HOLIDAY_LOCATION, optional: false } });
        const holidayDays = new Set(holidays.map((holiday) => holiday.holidayDate.toISOString().slice(0, 10)));
        const leaveTally = {};
        const attendance = [];
        for (let day = utcDate(year, 1, 1); day <= asOf; day = new Date(day.getTime() + 86_400_000)) {
            const weekday = day.getUTCDay();
            const key = day.toISOString().slice(0, 10);
            const base = { employeeId: employee.id, workDate: day, recordSource: 'SIMULATED' };
            if (weekday === 0 || weekday === 6) {
                attendance.push({ ...base, status: 'WEEKLY_OFF', checkIn: null, checkOut: null, workingHours: null });
                continue;
            }
            if (holidayDays.has(key)) {
                attendance.push({ ...base, status: 'HOLIDAY', checkIn: null, checkOut: null, workingHours: null });
                continue;
            }
            const roll = random();
            if (roll < 0.03 && key < asOf.toISOString().slice(0, 10)) {
                const leave = pick(company_data_1.LEAVE_POLICIES, random).leaveType;
                leaveTally[leave] = (leaveTally[leave] ?? 0) + 1;
                attendance.push({ ...base, status: 'ON_LEAVE', checkIn: null, checkOut: null, workingHours: null });
                continue;
            }
            const checkIn = new Date(day.getTime() + 4 * 3_600_000 + Math.floor(random() * 60) * 60_000);
            const hours = roll < 0.05 ? 4.5 : Math.round((8 + random() * 1.5) * 100) / 100;
            attendance.push({
                ...base,
                status: roll < 0.05 ? 'HALF_DAY' : roll < 0.15 ? 'WORK_FROM_HOME' : 'PRESENT',
                checkIn,
                checkOut: new Date(checkIn.getTime() + hours * 3_600_000),
                workingHours: hours,
            });
        }
        await this.prisma.attendance.createMany({ data: attendance, skipDuplicates: true });
        const policies = await this.prisma.leavePolicy.findMany({ where: { year } });
        for (const policy of policies) {
            await this.prisma.leaveBalance.upsert({
                where: { employeeId_leavePolicyId: { employeeId: employee.id, leavePolicyId: policy.id } },
                update: {},
                create: { employeeId: employee.id, leavePolicyId: policy.id, usedDays: leaveTally[policy.leaveType] ?? 0 },
            });
        }
    }
};
exports.ProvisioningService = ProvisioningService;
exports.ProvisioningService = ProvisioningService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        knowledge_service_1.KnowledgeService])
], ProvisioningService);
//# sourceMappingURL=provisioning.service.js.map