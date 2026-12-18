import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { PayrollEngine } from "@/lib/payroll/PayrollEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const denied = await requirePermission("payroll.approve");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;

    const payrollRun = await PayrollEngine.finalizePayrollRun(id, user.id);

    return NextResponse.json({
      success: true,
      message: `Payroll for ${payrollRun.month}/${payrollRun.year} finalized and posted to General Ledger.`,
      payrollRun,
    });
  } catch (error: any) {
    console.error("POST /api/payroll/runs/[id]/finalize error:", error);
    return NextResponse.json({ error: error.message || "Failed to finalize payroll run" }, { status: 400 });
  }
}
