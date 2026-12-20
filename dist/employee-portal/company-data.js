"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEPARTMENT_OPTIONS = exports.COMPANY_POLICY_TEXT = exports.LEAVE_POLICIES = exports.COMPANY_HOLIDAYS = exports.COMPANY_NAME = void 0;
exports.COMPANY_NAME = 'QuantamSphereHRportal';
// Demo calendar for the simulated year; dates are applied to SIMULATION_YEAR.
exports.COMPANY_HOLIDAYS = [
    { month: 1, day: 1, name: "New Year's Day" },
    { month: 1, day: 14, name: 'Makar Sankranti / Pongal', optional: true },
    { month: 1, day: 26, name: 'Republic Day' },
    { month: 3, day: 4, name: 'Holi' },
    { month: 3, day: 21, name: 'Eid-ul-Fitr' },
    { month: 4, day: 3, name: 'Good Friday' },
    { month: 4, day: 14, name: 'Dr. Ambedkar Jayanti', optional: true },
    { month: 5, day: 1, name: 'Labour Day' },
    { month: 5, day: 27, name: 'Bakrid / Eid-ul-Adha' },
    { month: 8, day: 15, name: 'Independence Day' },
    { month: 9, day: 14, name: 'Ganesh Chaturthi' },
    { month: 10, day: 2, name: 'Gandhi Jayanti' },
    { month: 10, day: 20, name: 'Dussehra' },
    { month: 11, day: 8, name: 'Diwali' },
    { month: 12, day: 25, name: 'Christmas' },
];
exports.LEAVE_POLICIES = [
    { leaveType: 'CASUAL', label: 'Casual Leave', days: 12, description: 'Short-notice personal needs; max 3 consecutive days.' },
    { leaveType: 'SICK', label: 'Sick Leave', days: 8, description: 'Illness or medical appointments; a medical certificate is needed beyond 2 days.' },
    { leaveType: 'PRIVILEGE', label: 'Privilege Leave', days: 15, description: 'Planned vacation; apply at least 7 days in advance.' },
];
exports.COMPANY_POLICY_TEXT = [
    {
        key: 'policy-working-hours',
        title: 'Working hours and attendance policy',
        content: `${exports.COMPANY_NAME} working hours are 9:30 AM to 6:30 PM, Monday to Friday, with Saturday and Sunday as weekly offs. ` +
            'A day with fewer than 4 working hours is marked absent, and 4 to 8 hours is a half day. Work from home needs manager approval.',
    },
    {
        key: 'policy-payroll',
        title: 'Payroll and payslip policy',
        content: 'Salary is credited on the last working day of each month. Payslips show basic salary, HRA, special allowance, ' +
            'other allowances, provident fund (12% of basic, capped at Rs 1,800 per month), professional tax and income tax (TDS under the new tax regime).',
    },
    {
        key: 'policy-leave',
        title: 'Leave policy',
        content: exports.LEAVE_POLICIES.map((p) => `${p.label}: ${p.days} days per year. ${p.description}`).join(' ') +
            ' Unused leave does not carry over except Privilege Leave up to 5 days.',
    },
    {
        key: 'policy-support',
        title: 'HR support contacts',
        content: `For HR queries email hr@QuantamSpherehrportal.example. Payroll queries go to payroll@QuantamSpherehrportal.example. ${exports.COMPANY_NAME} HR support hours are 10 AM to 5 PM on working days.`,
    },
];
exports.DEPARTMENT_OPTIONS = [
    { department: 'Engineering', designations: ['Software Engineer', 'Senior Software Engineer', 'QA Engineer'] },
    { department: 'Product', designations: ['Product Analyst', 'Product Manager'] },
    { department: 'People & Culture', designations: ['HR Executive', 'Talent Partner'] },
    { department: 'Finance', designations: ['Finance Analyst', 'Accountant'] },
    { department: 'Sales', designations: ['Account Executive', 'Business Development Associate'] },
];
//# sourceMappingURL=company-data.js.map