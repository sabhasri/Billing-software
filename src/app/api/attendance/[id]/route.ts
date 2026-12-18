import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { ATTENDANCE_STATUSES, hasNoTimes } from "@/lib/attendanceStatus";

function calculateWorkingHours(checkIn?: string | null, checkOut?: string | null): number {
  if (!checkIn || !checkOut) return 0;
  const [inH, inM] = checkIn.split(":").map(Number);
  const [outH, outM] = checkOut.split(":").map(Number);

  if (isNaN(inH) || isNaN(inM) || isNaN(outH) || isNaN(outM)) return 0;

  const startMins = inH * 60 + inM;
  const endMins = outH * 60 + outM;

  if (endMins < startMins) return 0;

  const diffMins = endMins - startMins;
  return Number((diffMins / 60).toFixed(2));
}

const attendanceUpdateSchema = z.object({
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  checkInTime: z.string().optional().nullable(),
  checkOutTime: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const record: any = await prisma.attendance.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true } },
      },
    });

    if (!record) {
      return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
    }

    return NextResponse.json({
      id: record.id,
      date: new Date(record.date).toISOString().split("T")[0],
      userId: record.userId,
      employeeCode: record.user?.employeeCode || `EMP-${record.userId.substring(0, 4).toUpperCase()}`,
      employeeName: record.user?.name || "Unknown Employee",
      department: record.user?.department || "Sales",
      designation: record.user?.designation || "Executive",
      status: record.status,
      checkInTime: record.checkInTime || "",
      checkOutTime: record.checkOutTime || "",
      workingHours: Number(record.workingHours || 0),
      notes: record.notes || "",
      updatedAt: record.updatedAt,
    });
  } catch (error: any) {
    console.error("GET /api/attendance/[id] error:", error);
    return NextResponse.json({ error: "Failed to fetch attendance details" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const existing: any = await prisma.attendance.findUnique({ where: { id } });

    if (!existing) {
      return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
    }

    const body = await req.json();
    const validation = attendanceUpdateSchema.safeParse(body);

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Invalid update request payload";
      return NextResponse.json({ error: firstErrMsg }, { status: 400 });
    }

    const data = validation.data;
    const newStatus = data.status || existing.status;
    const noTimes = hasNoTimes(newStatus);
    const checkIn = noTimes ? null : data.checkInTime !== undefined ? data.checkInTime : existing.checkInTime;
    const checkOut = noTimes ? null : data.checkOutTime !== undefined ? data.checkOutTime : existing.checkOutTime;

    let wHours = noTimes ? 0 : existing.workingHours;
    if (checkIn && checkOut) {
      wHours = calculateWorkingHours(checkIn, checkOut);
      if (wHours === 0 && checkIn !== checkOut) {
        return NextResponse.json(
          { error: `Check-out time (${checkOut}) cannot be before check-in time (${checkIn}).` },
          { status: 400 }
        );
      }
    }

    const updated: any = await prisma.attendance.update({
      where: { id },
      data: {
        status: newStatus,
        checkInTime: checkIn || null,
        checkOutTime: checkOut || null,
        workingHours: wHours,
        notes: data.notes !== undefined ? data.notes : existing.notes,
      },
      include: {
        user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true } },
      },
    });

    try {
      const currentUser = await getCurrentUser();
      if (currentUser) {
        await createAuditLog({
          userId: currentUser.id,
          module: "Attendance",
          action: "Attendance Edit",
          description: `Updated attendance for "${updated.user?.name}" to '${updated.status}'`,
          referenceId: updated.id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      id: updated.id,
      date: new Date(updated.date).toISOString().split("T")[0],
      userId: updated.userId,
      employeeCode: updated.user?.employeeCode || `EMP-${updated.userId.substring(0, 4).toUpperCase()}`,
      employeeName: updated.user?.name || "Unknown Employee",
      department: updated.user?.department || "Sales",
      designation: updated.user?.designation || "Executive",
      status: updated.status,
      checkInTime: updated.checkInTime || "",
      checkOutTime: updated.checkOutTime || "",
      workingHours: Number(updated.workingHours || 0),
      notes: updated.notes || "",
      updatedAt: updated.updatedAt,
    });
  } catch (error: any) {
    console.error("PUT /api/attendance/[id] error:", error);
    return NextResponse.json({ error: "Failed to update attendance record" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const existing = await prisma.attendance.findUnique({ where: { id } });

    if (!existing) {
      return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
    }

    await prisma.attendance.delete({ where: { id } });

    try {
      const currentUser = await getCurrentUser();
      if (currentUser) {
        await createAuditLog({
          userId: currentUser.id,
          module: "Attendance",
          action: "Attendance Deleted",
          description: `Deleted attendance entry ID ${id}`,
          referenceId: id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      success: true,
      message: "Attendance entry deleted successfully.",
    });
  } catch (error: any) {
    console.error("DELETE /api/attendance/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete attendance record" }, { status: 500 });
  }
}
