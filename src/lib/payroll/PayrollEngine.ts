import { prisma } from "@/lib/prisma";
import { postVoucherTransaction, VoucherLine } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { createAuditLog } from "@/lib/auditLogger";
import { PAID_OFF_STATUSES } from "@/lib/attendanceStatus";

interface ProfessionalTaxSlab {
  upTo: number | null; // null = no upper bound (final slab)
  tax: number;
}

const DEFAULT_PAYROLL_SETTINGS = {
  pfEnabled: true,
  pfEmployeeRate: 12.0,
  pfEmployerRate: 12.0,
  esiEnabled: false,
  esiEmployeeRate: 0.75,
  esiThreshold: 21000.0,
  professionalTaxSlabs: [] as ProfessionalTaxSlab[],
  tdsEnabled: false,
  tdsDefaultRate: 0.0,
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function monthRange(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month - 1, daysInMonth(year, month), 23, 59, 59, 999));
  return { start, end };
}

function calcProfessionalTax(grossEarnings: number, slabs: ProfessionalTaxSlab[]): number {
  if (!Array.isArray(slabs) || slabs.length === 0) return 0;
  const sorted = [...slabs].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  for (const slab of sorted) {
    if (slab.upTo === null || grossEarnings <= slab.upTo) {
      return round2(slab.tax);
    }
  }
  return round2(sorted[sorted.length - 1]?.tax || 0);
}

async function getPayrollSettings(storeId: string, tx: any) {
  const settings = await tx.payrollSettings.findUnique({ where: { storeId } });
  if (!settings) return { storeId, ...DEFAULT_PAYROLL_SETTINGS };
  return {
    ...settings,
    pfEmployeeRate: Number(settings.pfEmployeeRate),
    pfEmployerRate: Number(settings.pfEmployerRate),
    esiEmployeeRate: Number(settings.esiEmployeeRate),
    esiThreshold: Number(settings.esiThreshold),
    tdsDefaultRate: Number(settings.tdsDefaultRate),
    professionalTaxSlabs: (settings.professionalTaxSlabs as unknown as ProfessionalTaxSlab[]) || [],
  };
}

export interface RunPayrollResult {
  payrollRun: any;
  payslipsCreated: number;
  skippedEmployees: Array<{ userId: string; name: string; reason: string }>;
}

export class PayrollEngine {
  /**
   * Generate Draft payslips for every active employee with an applicable Salary Structure
   * for the given month/year. Does not post to the General Ledger — call finalizePayrollRun for that.
   */
  static async runPayroll(storeId: string, userId: string, month: number, year: number): Promise<RunPayrollResult> {
    if (month < 1 || month > 12) throw new Error("Month must be between 1 and 12.");

    const existing = await prisma.payrollRun.findUnique({
      where: { storeId_month_year: { storeId, month, year } },
    });
    if (existing) {
      throw new Error(`A payroll run for ${month}/${year} already exists (status: ${existing.status}).`);
    }

    const { start: monthStart, end: monthEnd } = monthRange(year, month);
    const totalDays = daysInMonth(year, month);

    return prisma.$transaction(async (tx) => {
      const settings = await getPayrollSettings(storeId, tx);

      const employees = await tx.user.findMany({
        where: { storeId, status: "Active" },
        select: { id: true, name: true, employeeCode: true },
      });

      const payrollRun = await tx.payrollRun.create({
        data: {
          storeId,
          month,
          year,
          status: "Draft",
          processedById: userId,
          processedAt: new Date(),
        },
      });

      const skippedEmployees: RunPayrollResult["skippedEmployees"] = [];
      let totalGross = 0;
      let totalDeductions = 0;
      let totalNet = 0;
      let payslipsCreated = 0;

      for (const emp of employees) {
        // Pick the Salary Structure whose effective date range covers the end of the target month.
        const structure = await tx.salaryStructure.findFirst({
          where: {
            userId: emp.id,
            effectiveFrom: { lte: monthEnd },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: monthEnd } }],
          },
          orderBy: { effectiveFrom: "desc" },
        });

        if (!structure) {
          skippedEmployees.push({ userId: emp.id, name: emp.name, reason: "No salary structure configured for this period." });
          continue;
        }

        const attendanceRecords = await tx.attendance.findMany({
          where: { userId: emp.id, date: { gte: monthStart, lte: monthEnd } },
        });

        let presentUnits = 0;
        let absentUnits = 0;
        let paidLeaveDays = 0;
        for (const rec of attendanceRecords) {
          if (rec.status === "Present") presentUnits += 1;
          else if (rec.status === "Half Day") {
            presentUnits += 0.5;
            absentUnits += 0.5;
          } else if ((PAID_OFF_STATUSES as readonly string[]).includes(rec.status)) {
            // Leave, Week Off and Holiday are paid days (never loss of pay).
            paidLeaveDays += 1;
          } else if (rec.status === "Absent") absentUnits += 1;
        }
        // Days with no attendance record are conservatively treated as unpaid absence (LOP).
        const unmarkedDays = totalDays - attendanceRecords.length;
        absentUnits += Math.max(0, unmarkedDays);

        const basicSalary = Number(structure.basicSalary);
        const hra = Number(structure.hra);
        const allowances = Number(structure.allowances);
        const otherEarnings = Number(structure.otherEarnings);
        const grossEarnings = round2(basicSalary + hra + allowances + otherEarnings);

        const perDaySalary = totalDays > 0 ? grossEarnings / totalDays : 0;
        const lopDeduction = round2(perDaySalary * absentUnits);

        const pfDeduction = settings.pfEnabled ? round2(basicSalary * (settings.pfEmployeeRate / 100)) : 0;
        const esiDeduction =
          settings.esiEnabled && grossEarnings <= settings.esiThreshold
            ? round2(grossEarnings * (settings.esiEmployeeRate / 100))
            : 0;
        const professionalTax = calcProfessionalTax(grossEarnings, settings.professionalTaxSlabs);
        const tdsDeduction = settings.tdsEnabled ? round2(grossEarnings * (settings.tdsDefaultRate / 100)) : 0;
        const otherDeductions = 0;

        const totalDeductionsForEmp = round2(
          pfDeduction + esiDeduction + professionalTax + tdsDeduction + lopDeduction + otherDeductions
        );
        const netSalary = round2(grossEarnings - totalDeductionsForEmp);

        await tx.payslip.create({
          data: {
            storeId,
            payrollRunId: payrollRun.id,
            userId: emp.id,
            salaryStructureId: structure.id,
            daysInMonth: totalDays,
            daysPresent: Math.round(presentUnits),
            daysAbsent: Math.round(absentUnits),
            paidLeaveDays,
            basicSalary,
            hra,
            allowances,
            otherEarnings,
            grossEarnings,
            pfDeduction,
            esiDeduction,
            professionalTax,
            tdsDeduction,
            lopDeduction,
            otherDeductions,
            totalDeductions: totalDeductionsForEmp,
            netSalary,
            status: "Draft",
          },
        });

        payslipsCreated += 1;
        totalGross += grossEarnings;
        totalDeductions += totalDeductionsForEmp;
        totalNet += netSalary;
      }

      const updatedRun = await tx.payrollRun.update({
        where: { id: payrollRun.id },
        data: {
          totalGross: round2(totalGross),
          totalDeductions: round2(totalDeductions),
          totalNet: round2(totalNet),
        },
      });

      await createAuditLog({
        userId,
        module: "Payroll",
        action: "Payroll Run Created",
        description: `Generated ${payslipsCreated} draft payslip(s) for ${month}/${year}${
          skippedEmployees.length ? ` (${skippedEmployees.length} employee(s) skipped - no salary structure)` : ""
        }`,
        referenceId: payrollRun.id,
        tx,
      });

      return { payrollRun: updatedRun, payslipsCreated, skippedEmployees };
    });
  }

  /**
   * Locks a Draft payroll run and posts one consolidated GL voucher for the whole run.
   * LOP and ad-hoc "other" deductions reduce the expensed amount (never earned/owed to anyone);
   * PF/ESI/Professional Tax/TDS post to their respective statutory payable liabilities;
   * the remaining net pay posts to Salaries Payable until settled via markPayslipPaid.
   */
  static async finalizePayrollRun(runId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.findUnique({
        where: { id: runId },
        include: { payslips: true },
      });
      if (!run) throw new Error("Payroll run not found.");
      if (run.status !== "Draft") {
        throw new Error(`Cannot finalize a payroll run in '${run.status}' status.`);
      }
      if (run.payslips.length === 0) {
        throw new Error("Cannot finalize a payroll run with no payslips.");
      }

      const settings = await getPayrollSettings(run.storeId, tx);

      let salaryExpense = 0;
      let employerPfExpense = 0;
      let pfPayable = 0;
      let esiPayable = 0;
      let ptPayable = 0;
      let tdsPayable = 0;
      let salariesPayable = 0;

      for (const p of run.payslips) {
        const gross = Number(p.grossEarnings);
        const lop = Number(p.lopDeduction);
        const other = Number(p.otherDeductions);
        const pf = Number(p.pfDeduction);
        const esi = Number(p.esiDeduction);
        const pt = Number(p.professionalTax);
        const tds = Number(p.tdsDeduction);
        const net = Number(p.netSalary);
        const basic = Number(p.basicSalary);

        salaryExpense += gross - lop - other;
        pfPayable += pf;
        if (settings.pfEnabled) {
          const employerShare = round2(basic * (settings.pfEmployerRate / 100));
          employerPfExpense += employerShare;
          pfPayable += employerShare;
        }
        esiPayable += esi;
        ptPayable += pt;
        tdsPayable += tds;
        salariesPayable += net;
      }

      const lines: VoucherLine[] = [
        { accountCode: ACCOUNT_CODES.SALARY_EXPENSE, debit: round2(salaryExpense), credit: 0, description: "Salary & Wages Expense" },
      ];
      if (employerPfExpense > 0) {
        lines.push({ accountCode: ACCOUNT_CODES.EMPLOYER_PF_EXPENSE, debit: round2(employerPfExpense), credit: 0, description: "Employer PF Contribution" });
      }
      if (pfPayable > 0) {
        lines.push({ accountCode: ACCOUNT_CODES.PF_PAYABLE, debit: 0, credit: round2(pfPayable), description: "PF Payable (Employee + Employer)" });
      }
      if (esiPayable > 0) {
        lines.push({ accountCode: ACCOUNT_CODES.ESI_PAYABLE, debit: 0, credit: round2(esiPayable), description: "ESI Payable" });
      }
      if (ptPayable > 0) {
        lines.push({ accountCode: ACCOUNT_CODES.PROFESSIONAL_TAX_PAYABLE, debit: 0, credit: round2(ptPayable), description: "Professional Tax Payable" });
      }
      if (tdsPayable > 0) {
        lines.push({ accountCode: ACCOUNT_CODES.TDS_PAYABLE, debit: 0, credit: round2(tdsPayable), description: "TDS Payable (Salaries)" });
      }
      lines.push({ accountCode: ACCOUNT_CODES.SALARIES_PAYABLE, debit: 0, credit: round2(salariesPayable), description: "Net Salaries Payable" });

      await postVoucherTransaction({
        storeId: run.storeId,
        userId,
        voucherNumber: `PAYROLL-${run.year}${String(run.month).padStart(2, "0")}`,
        voucherType: "Payroll",
        referenceType: "PayrollRun",
        referenceId: run.id,
        transactionDate: new Date(),
        description: `Payroll for ${run.month}/${run.year} (${run.payslips.length} employee(s))`,
        lines,
        tx,
      });

      await tx.payslip.updateMany({
        where: { payrollRunId: run.id },
        data: { status: "Finalized" },
      });

      const updatedRun = await tx.payrollRun.update({
        where: { id: run.id },
        data: { status: "Finalized", finalizedAt: new Date() },
      });

      await createAuditLog({
        userId,
        module: "Payroll",
        action: "Payroll Run Finalized",
        description: `Finalized payroll for ${run.month}/${run.year} and posted to General Ledger (Net Payable: ₹${round2(salariesPayable).toFixed(2)})`,
        referenceId: run.id,
        tx,
      });

      return updatedRun;
    });
  }

  /**
   * Marks a single Finalized payslip as Paid and clears its share of Salaries Payable
   * against Cash/Bank. If every payslip in the run is now Paid, the run itself is marked Paid.
   */
  static async markPayslipPaid(payslipId: string, paymentMode: "Cash" | "Bank", paymentReference: string | undefined, userId: string) {
    return prisma.$transaction(async (tx) => {
      const payslip = await tx.payslip.findUnique({
        where: { id: payslipId },
        include: { user: { select: { name: true, employeeCode: true } } },
      });
      if (!payslip) throw new Error("Payslip not found.");
      if (payslip.status !== "Finalized") {
        throw new Error(`Cannot mark payslip as paid from '${payslip.status}' status. Finalize the payroll run first.`);
      }

      const netSalary = Number(payslip.netSalary);
      const debitAccount = paymentMode === "Cash" ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK;

      const updated = await tx.payslip.update({
        where: { id: payslipId },
        data: {
          status: "Paid",
          paymentMode,
          paymentReference: paymentReference || null,
          paidAt: new Date(),
        },
      });

      await postVoucherTransaction({
        storeId: payslip.storeId,
        userId,
        voucherNumber: `PAYSLIP-PAY-${payslip.id.slice(0, 8).toUpperCase()}`,
        voucherType: "Salary Payment",
        referenceType: "Payslip",
        referenceId: payslip.id,
        transactionDate: new Date(),
        description: `Salary payment to ${payslip.user.name} (${payslip.user.employeeCode || payslip.userId}) via ${paymentMode}`,
        lines: [
          { accountCode: ACCOUNT_CODES.SALARIES_PAYABLE, debit: netSalary, credit: 0, description: "Clear Salaries Payable" },
          { accountCode: debitAccount, debit: 0, credit: netSalary, description: `Credit ${paymentMode} for salary payment` },
        ],
        tx,
      });

      await createAuditLog({
        userId,
        module: "Payroll",
        action: "Payslip Paid",
        description: `Marked salary paid for ${payslip.user.name} (${payslip.user.employeeCode || payslip.userId}) - ₹${netSalary.toFixed(2)} via ${paymentMode}`,
        referenceId: payslip.id,
        tx,
      });

      const remainingUnpaid = await tx.payslip.count({
        where: { payrollRunId: payslip.payrollRunId, status: { not: "Paid" } },
      });
      if (remainingUnpaid === 0) {
        await tx.payrollRun.update({ where: { id: payslip.payrollRunId }, data: { status: "Paid" } });
      }

      return updated;
    });
  }
}
