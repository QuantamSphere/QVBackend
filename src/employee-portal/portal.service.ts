import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LEAVE_POLICIES } from './company-data';
import { KnowledgeService } from './knowledge.service';
import { asOfDate, HOLIDAY_LOCATION, simulationYear } from './provisioning.service';

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);
const num = (value: unknown): number => Number(value);

@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledge: KnowledgeService,
  ) {}

  async profile(employeeId: string) {
    const employee = await this.prisma.employee.findUniqueOrThrow({
      where: { id: employeeId },
      include: { user: true, department: true, designation: true },
    });
    return {
      name: employee.user.displayName,
      email: employee.user.email,
      employeeNumber: employee.employeeNumber,
      department: employee.department.name,
      designation: employee.designation.name,
      workLocation: employee.workLocation,
      employmentType: employee.employmentType,
      joiningDate: isoDate(employee.joiningDate),
      simulationYear: employee.simulationYear,
    };
  }

  private mapPayslip(record: Awaited<ReturnType<PrismaService['payrollRecord']['findMany']>>[number]) {
    return {
      id: record.id,
      period: isoDate(record.periodStart),
      status: record.status,
      basicSalary: num(record.basicSalary),
      hra: num(record.hra),
      specialAllowance: num(record.specialAllowance),
      otherAllowances: num(record.otherAllowances),
      grossSalary: num(record.grossSalary),
      pfDeduction: num(record.pfDeduction),
      professionalTax: num(record.professionalTax),
      incomeTax: num(record.incomeTax),
      otherDeductions: num(record.otherDeductions),
      netSalary: num(record.netSalary),
    };
  }

  async payslips(employeeId: string) {
    const records = await this.prisma.payrollRecord.findMany({ where: { employeeId }, orderBy: { periodStart: 'asc' } });
    return records.map((record) => this.mapPayslip(record));
  }

  async payslip(employeeId: string, id: string) {
    const record = await this.prisma.payrollRecord.findFirst({ where: { id, employeeId } });
    if (!record) throw new NotFoundException('Payslip not found.');
    return this.mapPayslip(record);
  }

  async holidays() {
    const rows = await this.prisma.holiday.findMany({
      where: { location: HOLIDAY_LOCATION, holidayDate: { gte: new Date(Date.UTC(simulationYear(), 0, 1)), lt: new Date(Date.UTC(simulationYear() + 1, 0, 1)) } },
      orderBy: { holidayDate: 'asc' },
    });
    return rows.map((row) => ({ id: row.id, date: isoDate(row.holidayDate), name: row.name, optional: row.optional }));
  }

  async leave(employeeId: string) {
    const [balances, requests, pending] = await Promise.all([
      this.prisma.leaveBalance.findMany({ where: { employeeId }, include: { policy: true } }),
      this.prisma.leaveRequest.findMany({ where: { employeeId }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.leaveRequest.findMany({ where: { employeeId, status: 'PENDING' } }),
    ]);
    const holidayDays = await this.holidayDays();
    const pendingByType: Record<string, number> = {};
    for (const request of pending) {
      pendingByType[request.leaveType] = (pendingByType[request.leaveType] ?? 0) + this.workingDays(request.startDate, request.endDate, holidayDays);
    }
    return {
      balances: balances.map((balance) => {
        const meta = LEAVE_POLICIES.find((policy) => policy.leaveType === balance.policy.leaveType);
        const total = num(balance.policy.annualEntitlement);
        const used = num(balance.usedDays);
        const pendingDays = pendingByType[balance.policy.leaveType] ?? 0;
        return { leaveType: balance.policy.leaveType, label: meta?.label ?? balance.policy.leaveType, total, used, pending: pendingDays, remaining: total - used - pendingDays };
      }),
      requests: requests.map((request) => ({
        id: request.id,
        leaveType: request.leaveType,
        startDate: isoDate(request.startDate),
        endDate: isoDate(request.endDate),
        reason: request.reason,
        status: request.status,
      })),
    };
  }

  private async holidayDays(): Promise<Set<string>> {
    const holidays = await this.prisma.holiday.findMany({ where: { location: HOLIDAY_LOCATION, optional: false } });
    return new Set(holidays.map((holiday) => isoDate(holiday.holidayDate)));
  }

  private workingDays(start: Date, end: Date, holidayDays: Set<string>): number {
    let count = 0;
    for (let day = start; day <= end; day = new Date(day.getTime() + 86_400_000)) {
      const weekday = day.getUTCDay();
      if (weekday !== 0 && weekday !== 6 && !holidayDays.has(isoDate(day))) count += 1;
    }
    return count;
  }

  async requestLeave(employeeId: string, input: { leaveType: string; startDate: string; endDate: string; reason?: string | undefined }) {
    const start = new Date(`${input.startDate.slice(0, 10)}T00:00:00.000Z`);
    const end = new Date(`${input.endDate.slice(0, 10)}T00:00:00.000Z`);
    if (end < start) throw new BadRequestException('End date must not be before the start date.');
    if (start.getUTCFullYear() !== simulationYear() || end.getUTCFullYear() !== simulationYear()) {
      throw new BadRequestException(`Leave can only be requested within ${simulationYear()}.`);
    }
    if (end.getTime() - start.getTime() > 60 * 86_400_000) throw new BadRequestException('Leave range is too long.');

    const days = this.workingDays(start, end, await this.holidayDays());
    if (days === 0) throw new BadRequestException('The selected dates contain no working days.');

    const overlap = await this.prisma.leaveRequest.findFirst({
      where: { employeeId, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: end }, endDate: { gte: start } },
    });
    if (overlap) throw new BadRequestException('You already have a leave request for these dates.');

    const summary = await this.leave(employeeId);
    const balance = summary.balances.find((item) => item.leaveType === input.leaveType);
    if (!balance || balance.remaining < days) {
      throw new BadRequestException(`Insufficient ${balance?.label ?? input.leaveType} balance: ${balance?.remaining ?? 0} day(s) remaining, ${days} requested.`);
    }
    const created = await this.prisma.leaveRequest.create({
      data: { employeeId, leaveType: input.leaveType, startDate: start, endDate: end, reason: input.reason?.trim() || null },
    });
    await this.knowledge.indexEmployee(employeeId);
    return { id: created.id, days, status: created.status };
  }

  async dashboard(employeeId: string) {
    const asOf = asOfDate();
    const [profile, payslips, leave, holidays, attendance] = await Promise.all([
      this.profile(employeeId),
      this.payslips(employeeId),
      this.leave(employeeId),
      this.holidays(),
      this.prisma.attendance.findMany({
        where: { employeeId, workDate: { gte: new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), 1)), lte: asOf } },
      }),
    ]);
    const today = isoDate(asOf);
    const latest = [...payslips].reverse().find((payslip) => payslip.status === 'PAID' || payslip.status === 'GENERATED') ?? null;
    const count = (status: string): number => attendance.filter((row) => row.status === status).length;
    return {
      profile,
      asOf: today,
      latestPayslip: latest,
      leaveBalances: leave.balances,
      upcomingHolidays: holidays.filter((holiday) => holiday.date >= today).slice(0, 4),
      attendanceThisMonth: {
        present: count('PRESENT'),
        workFromHome: count('WORK_FROM_HOME'),
        halfDay: count('HALF_DAY'),
        onLeave: count('ON_LEAVE'),
      },
    };
  }
}
