import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 366;
const GRID_MAX_DAYS = 62;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function parseDay(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return isNaN(d.getTime()) ? null : d;
}

const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1;

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const start = parseDay(searchParams.get("startDate"));
    const end = parseDay(searchParams.get("endDate"));
    if (!start || !end) {
      return NextResponse.json({ error: "startDate and endDate (YYYY-MM-DD) are required." }, { status: 400 });
    }
    if (end < start) {
      return NextResponse.json({ error: "End date cannot be before start date." }, { status: 400 });
    }

    const totalDays = daysBetween(start, end);
    if (totalDays > MAX_RANGE_DAYS) {
      return NextResponse.json({ error: `Choose a range of at most ${MAX_RANGE_DAYS} days.` }, { status: 400 });
    }

    // "Today" as seen by the user's browser, so future days are never reported as unmarked.
    const asOf = parseDay(searchParams.get("asOf")) || parseDay(isoDay(new Date()))!;
    const lastCountable = end < asOf ? end : asOf;
    const gridAvailable = totalDays <= GRID_MAX_DAYS;

    const employees = await prisma.user.findMany({
      where: { storeId: store.id, status: "Active" },
      select: { id: true, name: true, employeeCode: true, department: true, designation: true, dateOfJoining: true },
      orderBy: { name: "asc" },
    });

    const records = await prisma.attendance.findMany({
      where: {
        storeId: store.id,
        userId: { in: employees.map((e) => e.id) },
        date: { gte: start, lte: end },
      },
      select: { userId: true, date: true, status: true, workingHours: true },
    });

    const recordsByUser = new Map<string, typeof records>();
    for (const r of records) {
      const list = recordsByUser.get(r.userId) || [];
      list.push(r);
      recordsByUser.set(r.userId, list);
    }

    const rows = employees.map((emp) => {
      // Days before an employee joined are not "unmarked".
      const joined = emp.dateOfJoining ? parseDay(isoDay(emp.dateOfJoining)) : null;
      const activeFrom = joined && joined > start ? joined : start;
      const countableDays = lastCountable >= activeFrom ? daysBetween(activeFrom, lastCountable) : 0;

      const counts = { present: 0, halfDay: 0, absent: 0, leave: 0, weekOff: 0, holiday: 0 };
      let totalHours = 0;
      let markedInCountable = 0;
      const days: Record<string, string> = {};

      for (const r of recordsByUser.get(emp.id) || []) {
        if (r.status === "Present") counts.present++;
        else if (r.status === "Half Day") counts.halfDay++;
        else if (r.status === "Absent") counts.absent++;
        else if (r.status === "Leave") counts.leave++;
        else if (r.status === "Week Off") counts.weekOff++;
        else if (r.status === "Holiday") counts.holiday++;

        totalHours += Number(r.workingHours || 0);
        if (r.date >= activeFrom && r.date <= lastCountable) markedInCountable++;
        if (gridAvailable) days[isoDay(r.date)] = r.status;
      }

      return {
        id: emp.id,
        name: emp.name,
        employeeCode: emp.employeeCode || `EMP-${emp.id.substring(0, 4).toUpperCase()}`,
        department: emp.department || "",
        designation: emp.designation || "",
        activeFrom: isoDay(activeFrom),
        countableDays,
        ...counts,
        unmarked: Math.max(0, countableDays - markedInCountable),
        totalHours: Number(totalHours.toFixed(2)),
        ...(gridAvailable ? { days } : {}),
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        present: acc.present + r.present,
        halfDay: acc.halfDay + r.halfDay,
        absent: acc.absent + r.absent,
        leave: acc.leave + r.leave,
        weekOff: acc.weekOff + r.weekOff,
        holiday: acc.holiday + r.holiday,
        unmarked: acc.unmarked + r.unmarked,
        totalHours: Number((acc.totalHours + r.totalHours).toFixed(2)),
      }),
      { present: 0, halfDay: 0, absent: 0, leave: 0, weekOff: 0, holiday: 0, unmarked: 0, totalHours: 0 }
    );

    return NextResponse.json({
      range: { startDate: isoDay(start), endDate: isoDay(end), totalDays },
      asOf: isoDay(asOf),
      gridAvailable,
      employees: rows,
      totals,
    });
  } catch (error: any) {
    console.error("GET /api/attendance/report error:", error);
    return NextResponse.json({ error: "Failed to build attendance report" }, { status: 500 });
  }
}
