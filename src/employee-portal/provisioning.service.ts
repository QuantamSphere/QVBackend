import { Injectable, OnModuleInit } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Employee, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  COMPANY_HOLIDAYS,
  DEPARTMENT_OPTIONS,
  LEAVE_POLICIES,
} from './company-data';
import { KnowledgeService } from './knowledge.service';
import { calculateMonthlyPayslip } from './payroll-calculator';

export const HOLIDAY_LOCATION = 'Company';

export function simulationYear(): number {
  return Number(process.env.SIMULATION_YEAR ?? 2026);
}

export function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

// Last simulated day: today when inside the simulation year, otherwise the year boundary.
export function asOfDate(year = simulationYear(), now = new Date()): Date {
  const today = utcDate(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
  if (now.getUTCFullYear() === year) return today;
  return now.getUTCFullYear() > year ? utcDate(year, 12, 31) : utcDate(year, 1, 0);
}

function seededRandom(seed: string): () => number {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(items: readonly T[], random: () => number): T =>
  items[Math.floor(random() * items.length)] as T;

@Injectable()
export class ProvisioningService implements OnModuleInit {
  private companyReady = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledge: KnowledgeService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureCompanyData().catch(() => undefined);
  }

  async ensureCompanyData(): Promise<void> {
    if (this.companyReady) return;
    const year = simulationYear();
    await this.prisma.holiday.createMany({
      data: COMPANY_HOLIDAYS.map((holiday) => ({
        holidayDate: utcDate(year, holiday.month, holiday.day),
        name: holiday.name,
        location: HOLIDAY_LOCATION,
        optional: holiday.optional ?? false,
      })),
      skipDuplicates: true,
    });
    for (const policy of LEAVE_POLICIES) {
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
  async provision(user: User): Promise<Employee> {
    await this.ensureCompanyData();
    let employee = await this.prisma.employee.findUnique({ where: { userId: user.id } });
    if (!employee) employee = await this.createEmployee(user);

    const payrollCount = await this.prisma.payrollRecord.count({ where: { employeeId: employee.id } });
    if (payrollCount < 12) {
      await this.generateYear(employee, user);
      await this.knowledge.indexEmployee(employee.id);
    } else if ((await this.knowledge.employeeChunkCount(employee.id)) === 0) {
      await this.knowledge.indexEmployee(employee.id);
    }
    return employee;
  }

  private async createEmployee(user: User): Promise<Employee> {
    const random = seededRandom(`employee:${user.email}`);
    const option = pick(DEPARTMENT_OPTIONS, random);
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
      } catch (error) {
        const code = (error as { code?: string }).code;
        const existing = await this.prisma.employee.findUnique({ where: { userId: user.id } });
        if (existing) return existing;
        if (code !== 'P2002' || attempt === 4) throw error;
      } finally {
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

  private async generateYear(employee: Employee, user: User): Promise<void> {
    const year = simulationYear();
    const asOf = asOfDate(year);
    const random = seededRandom(`year:${user.email}:${year}`);
    const annualCtc = Math.round((600_000 + random() * 1_800_000) / 10_000) * 10_000;
    const payslip = calculateMonthlyPayslip(annualCtc);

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

    const holidays = await this.prisma.holiday.findMany({ where: { location: HOLIDAY_LOCATION, optional: false } });
    const holidayDays = new Set(holidays.map((holiday) => holiday.holidayDate.toISOString().slice(0, 10)));
    const leaveTally: Record<string, number> = {};
    const attendance: Array<{
      employeeId: string;
      workDate: Date;
      status: 'PRESENT' | 'HALF_DAY' | 'ON_LEAVE' | 'WEEKLY_OFF' | 'HOLIDAY' | 'WORK_FROM_HOME';
      checkIn: Date | null;
      checkOut: Date | null;
      workingHours: number | null;
      recordSource: 'SIMULATED';
    }> = [];

    for (let day = utcDate(year, 1, 1); day <= asOf; day = new Date(day.getTime() + 86_400_000)) {
      const weekday = day.getUTCDay();
      const key = day.toISOString().slice(0, 10);
      const base = { employeeId: employee.id, workDate: day, recordSource: 'SIMULATED' as const };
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
        const leave = pick(LEAVE_POLICIES, random).leaveType;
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
}
