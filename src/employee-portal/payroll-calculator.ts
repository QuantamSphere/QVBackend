export type MonthlyPayslip = {
  basicSalary: number;
  hra: number;
  specialAllowance: number;
  otherAllowances: number;
  grossSalary: number;
  pfDeduction: number;
  professionalTax: number;
  incomeTax: number;
  otherDeductions: number;
  netSalary: number;
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

// New tax regime slabs with standard deduction, 87A rebate up to Rs 12L taxable, and 4% cess.
export function annualIncomeTax(annualGross: number): number {
  const taxable = Math.max(0, annualGross - 75_000);
  if (taxable <= 1_200_000) return 0;
  const slabs: Array<[number, number]> = [
    [400_000, 0],
    [800_000, 0.05],
    [1_200_000, 0.1],
    [1_600_000, 0.15],
    [2_000_000, 0.2],
    [2_400_000, 0.25],
    [Infinity, 0.3],
  ];
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of slabs) {
    if (taxable > lower) tax += (Math.min(taxable, upper) - lower) * rate;
    lower = upper;
  }
  return tax * 1.04;
}

export function calculateMonthlyPayslip(annualCtc: number): MonthlyPayslip {
  const monthlyGross = annualCtc / 12;
  const basicSalary = round2(monthlyGross * 0.4);
  const hra = round2(basicSalary * 0.5);
  const otherAllowances = 2850;
  const specialAllowance = round2(monthlyGross - basicSalary - hra - otherAllowances);
  const grossSalary = round2(basicSalary + hra + specialAllowance + otherAllowances);
  const pfDeduction = round2(Math.min(basicSalary * 0.12, 1800));
  const professionalTax = 200;
  const incomeTax = round2(annualIncomeTax(grossSalary * 12) / 12);
  const otherDeductions = 0;
  const netSalary = round2(grossSalary - pfDeduction - professionalTax - incomeTax - otherDeductions);
  return {
    basicSalary,
    hra,
    specialAllowance,
    otherAllowances,
    grossSalary,
    pfDeduction,
    professionalTax,
    incomeTax,
    otherDeductions,
    netSalary,
  };
}
