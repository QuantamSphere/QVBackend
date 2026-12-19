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
exports.KnowledgeService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const company_data_1 = require("./company-data");
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const inr = (value) => `Rs ${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const isoDate = (date) => date.toISOString().slice(0, 10);
const longDate = (date) => `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()} (${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][date.getUTCDay()]})`;
let KnowledgeService = class KnowledgeService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async employeeChunkCount(employeeId) {
        return this.prisma.evaKnowledgeChunk.count({ where: { employeeId } });
    }
    /** Company-wide chunks (employeeId = null): holiday calendar and HR policies. */
    async indexCompany() {
        const holidays = await this.prisma.holiday.findMany({ orderBy: { holidayDate: 'asc' } });
        const chunks = [];
        for (let month = 0; month < 12; month += 1) {
            const inMonth = holidays.filter((holiday) => holiday.holidayDate.getUTCMonth() === month);
            if (inMonth.length === 0)
                continue;
            chunks.push({
                key: `holidays-${month + 1}`,
                type: 'holiday',
                title: `${company_data_1.COMPANY_NAME} company holidays in ${MONTHS[month]}`,
                content: `Company holidays in ${MONTHS[month]}: ` +
                    inMonth.map((holiday) => `${holiday.name} on ${longDate(holiday.holidayDate)}${holiday.optional ? ' (optional/restricted holiday)' : ''}`).join('; ') + '.',
            });
        }
        if (holidays.length > 0) {
            chunks.push({
                key: 'holidays-all',
                type: 'holiday',
                title: `${company_data_1.COMPANY_NAME} holiday calendar`,
                content: `Complete company holiday calendar (festival, public holiday list): ` +
                    holidays.map((holiday) => `${holiday.name} ${isoDate(holiday.holidayDate)}${holiday.optional ? ' optional' : ''}`).join('; ') +
                    `. Total ${holidays.filter((holiday) => !holiday.optional).length} fixed holidays and ${holidays.filter((holiday) => holiday.optional).length} optional holidays.`,
            });
        }
        for (const policy of company_data_1.COMPANY_POLICY_TEXT) {
            chunks.push({ key: policy.key, type: 'policy', title: policy.title, content: policy.content });
        }
        await this.prisma.$transaction([
            this.prisma.evaKnowledgeChunk.deleteMany({ where: { employeeId: null } }),
            this.prisma.evaKnowledgeChunk.createMany({
                data: chunks.map((chunk) => ({ employeeId: null, sourceType: chunk.type, sourceKey: chunk.key, title: chunk.title, content: chunk.content })),
            }),
        ]);
    }
    /** Employee-private chunks: profile, payslips, leave and attendance. Never shared across employees. */
    async indexEmployee(employeeId) {
        const employee = await this.prisma.employee.findUniqueOrThrow({
            where: { id: employeeId },
            include: {
                user: true,
                department: true,
                designation: true,
                payrollRecords: { orderBy: { periodStart: 'asc' } },
                leaveBalances: { include: { policy: true } },
                leaveRequests: { orderBy: { startDate: 'asc' } },
            },
        });
        const chunks = [];
        chunks.push({
            key: 'profile',
            type: 'profile',
            title: 'Employee profile',
            content: `Employee profile: name ${employee.user.displayName}, email ${employee.user.email}, employee ID ${employee.employeeNumber}, ` +
                `department ${employee.department.name}, designation ${employee.designation.name}, work location ${employee.workLocation}, ` +
                `employment type ${employee.employmentType}, date of joining ${longDate(employee.joiningDate)}.`,
        });
        for (const record of employee.payrollRecords) {
            const month = MONTHS[record.periodStart.getUTCMonth()];
            const year = record.periodStart.getUTCFullYear();
            chunks.push({
                key: `payslip-${isoDate(record.periodStart)}`,
                type: 'payslip',
                title: `Payslip ${month} ${year}`,
                content: `${month} ${year} payslip (salary slip, pay, take-home, net salary), status ${record.status}. ` +
                    `Basic ${inr(record.basicSalary)}, HRA ${inr(record.hra)}, special allowance ${inr(record.specialAllowance)}, other allowances ${inr(record.otherAllowances)}. ` +
                    `Gross salary ${inr(record.grossSalary)}. Deductions: provident fund PF ${inr(record.pfDeduction)}, professional tax ${inr(record.professionalTax)}, ` +
                    `income tax TDS ${inr(record.incomeTax)}, other ${inr(record.otherDeductions)}. Net salary (take-home) ${inr(record.netSalary)}.`,
            });
        }
        if (employee.payrollRecords.length > 0) {
            const first = employee.payrollRecords[0];
            const totalNet = employee.payrollRecords.reduce((sum, record) => sum + Number(record.netSalary), 0);
            chunks.push({
                key: 'payroll-summary',
                type: 'payslip',
                title: 'Annual salary summary',
                content: `Annual salary summary for ${first.periodStart.getUTCFullYear()}: monthly gross ${inr(first.grossSalary)}, monthly net ${inr(first.netSalary)}, ` +
                    `total net pay for 12 months ${inr(totalNet)}, annual CTC approximately ${inr(Number(first.grossSalary) * 12)}.`,
            });
        }
        chunks.push({
            key: 'leave-balance',
            type: 'leave',
            title: 'Leave balances',
            content: 'Leave balance (remaining leaves, vacation, days off): ' +
                employee.leaveBalances
                    .map((balance) => {
                    const total = Number(balance.policy.annualEntitlement);
                    const used = Number(balance.usedDays);
                    return `${balance.policy.leaveType.toLowerCase()} leave ${total - used} of ${total} days remaining (${used} used)`;
                })
                    .join('; ') + '.',
        });
        if (employee.leaveRequests.length > 0) {
            chunks.push({
                key: 'leave-requests',
                type: 'leave',
                title: 'Leave requests',
                content: 'Leave requests submitted: ' +
                    employee.leaveRequests.map((request) => `${request.leaveType.toLowerCase()} leave ${isoDate(request.startDate)} to ${isoDate(request.endDate)} is ${request.status}`).join('; ') + '.',
            });
        }
        const attendance = await this.prisma.attendance.findMany({ where: { employeeId }, orderBy: { workDate: 'asc' } });
        for (let month = 0; month < 12; month += 1) {
            const rows = attendance.filter((row) => row.workDate.getUTCMonth() === month);
            if (rows.length === 0)
                continue;
            const count = (status) => rows.filter((row) => row.status === status).length;
            const worked = rows.filter((row) => row.workingHours !== null);
            const averageHours = worked.length ? worked.reduce((sum, row) => sum + Number(row.workingHours), 0) / worked.length : 0;
            chunks.push({
                key: `attendance-${month + 1}`,
                type: 'attendance',
                title: `Attendance ${MONTHS[month]}`,
                content: `Attendance in ${MONTHS[month]}: present ${count('PRESENT')} days, work from home ${count('WORK_FROM_HOME')}, half day ${count('HALF_DAY')}, ` +
                    `on leave ${count('ON_LEAVE')}, holidays ${count('HOLIDAY')}, weekly offs ${count('WEEKLY_OFF')}. Average working hours ${averageHours.toFixed(1)} per day.`,
            });
        }
        await this.prisma.$transaction([
            this.prisma.evaKnowledgeChunk.deleteMany({ where: { employeeId } }),
            this.prisma.evaKnowledgeChunk.createMany({
                data: chunks.map((chunk) => ({ employeeId, sourceType: chunk.type, sourceKey: chunk.key, title: chunk.title, content: chunk.content })),
            }),
        ]);
    }
    /**
     * Every chunk the caller may see: their own records plus company-wide documents.
     * The employee filter is part of the query, so another employee's data can never be returned.
     * Ranking (FAISS + BM25) happens in the EVA service.
     */
    async candidates(employeeId) {
        return this.prisma.evaKnowledgeChunk.findMany({
            where: { OR: [{ employeeId }, { employeeId: null }] },
            select: { id: true, title: true, content: true, sourceType: true },
            orderBy: [{ sourceType: 'asc' }, { sourceKey: 'asc' }],
        });
    }
};
exports.KnowledgeService = KnowledgeService;
exports.KnowledgeService = KnowledgeService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], KnowledgeService);
//# sourceMappingURL=knowledge.service.js.map