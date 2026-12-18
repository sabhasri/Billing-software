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

  if (endMins < startMins) return 0; // Check-out before check-in invalid

  const diffMins = endMins - startMins;
  return Number((diffMins / 60).toFixed(2));
}

const singleAttendanceSchema = z.object({
  userId: z.string().min(1, "Employee ID is required"),
  date: z.string().min(1, "Date is required"),
  status: z.enum(ATTENDANCE_STATUSES),
  checkInTime: z.string().optional().nullable(),
  checkOutTime: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const bulkAttendanceSchema = z.object({
  date: z.string().min(1, "Date is required"),
  items: z.array(
    z.object({
      userId: z.string().min(1, "Employee ID is required"),
      status: z.enum(ATTENDANCE_STATUSES),
      checkInTime: z.string().optional().nullable(),
      checkOutTime: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    })
  ),
});

async function getDefaultStore() {
  let store = await prisma.store.findFirst();
  if (!store) {
    store = await prisma.store.create({
      data: {
        name: "BillMaster Enterprise POS",
        businessType: "Retail",
        address: "Sector 5, Rohini, Delhi",
        phone: "+91 98765 43210",
        email: "billing@billmaster.com",
      },
    });
  }
  return store;
}

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const defaultStore = await getDefaultStore();
    const { searchParams } = new URL(req.url);

    const dateParam = searchParams.get("date")?.trim();
    const startDateParam = searchParams.get("startDate")?.trim();
    const endDateParam = searchParams.get("endDate")?.trim();
    const userIdFilter = searchParams.get("userId")?.trim();
    const statusFilter = searchParams.get("status")?.trim() || "All";
    const storeFilter = searchParams.get("storeId")?.trim() || "All";
    const search = searchParams.get("search")?.trim() || "";

    // A non-Admin caller may only ever see their OWN store's attendance data, no matter what
    // storeId they pass. See BUG-019 in docs/audit/BUG_AND_ERROR_REPORT.md: previously the
    // storeId query parameter was used directly with no check that it matched the requesting
    // user's own store, so any authenticated user holding settings.manage could view another
    // store's attendance data just by changing the parameter.
    const roleName = typeof user.role === "string" ? user.role : user.role?.name;
    const isAdmin = roleName === "Admin";
    if (storeFilter !== "All" && storeFilter !== user.storeId && !isAdmin) {
      return NextResponse.json(
        { error: "You do not have permission to view another store's attendance data." },
        { status: 403 }
      );
    }

    const targetStoreId = storeFilter !== "All" ? storeFilter : defaultStore.id;

    // Date range construction
    let dateWhere: any = {};
    if (startDateParam && endDateParam) {
      const sDate = new Date(startDateParam);
      sDate.setUTCHours(0, 0, 0, 0);
      const eDate = new Date(endDateParam);
      eDate.setUTCHours(23, 59, 59, 999);
      dateWhere = { gte: sDate, lte: eDate };
    } else if (dateParam) {
      const d = new Date(dateParam);
      d.setUTCHours(0, 0, 0, 0);
      const endD = new Date(dateParam);
      endD.setUTCHours(23, 59, 59, 999);
      dateWhere = { gte: d, lte: endD };
    } else {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const endToday = new Date();
      endToday.setUTCHours(23, 59, 59, 999);
      dateWhere = { gte: today, lte: endToday };
    }

    const whereClause: any = {
      storeId: targetStoreId,
      date: dateWhere,
    };

    if (statusFilter !== "All") {
      whereClause.status = statusFilter;
    }

    if (userIdFilter && userIdFilter !== "All") {
      whereClause.userId = userIdFilter;
    }

    if (search) {
      whereClause.user = {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { employeeCode: { contains: search, mode: "insensitive" } },
        ],
      };
    }

    // Fetch active employees for selection dropdown/bulk list
    const employees = await prisma.user.findMany({
      where: { storeId: targetStoreId, status: "Active" },
      select: {
        id: true,
        name: true,
        employeeCode: true,
        department: true,
        designation: true,
      },
      orderBy: { name: "asc" },
    });

    const attendanceRecords = await prisma.attendance.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            employeeCode: true,
            department: true,
            designation: true,
            status: true,
          },
        },
      },
      orderBy: { date: "desc" },
    });

    const mapped = attendanceRecords.map((r: any) => ({
      id: r.id,
      date: r.date ? new Date(r.date).toISOString().split("T")[0] : "",
      userId: r.userId,
      employeeCode: r.user?.employeeCode || `EMP-${r.userId.substring(0, 4).toUpperCase()}`,
      employeeName: r.user?.name || "Unknown Employee",
      department: r.user?.department || "Sales",
      designation: r.user?.designation || "Executive",
      status: r.status,
      checkInTime: r.checkInTime || "",
      checkOutTime: r.checkOutTime || "",
      workingHours: r.workingHours ? Number(r.workingHours) : 0,
      notes: r.notes || "",
      updatedAt: r.updatedAt,
    }));

    // Calculate Summary Stats
    const presentCount = mapped.filter((r) => r.status === "Present").length;
    const absentCount = mapped.filter((r) => r.status === "Absent").length;
    const halfDayCount = mapped.filter((r) => r.status === "Half Day").length;
    const leaveCount = mapped.filter((r) => r.status === "Leave").length;
    const weekOffCount = mapped.filter((r) => r.status === "Week Off").length;
    const holidayCount = mapped.filter((r) => r.status === "Holiday").length;

    return NextResponse.json({
      records: mapped,
      summary: {
        totalRecords: mapped.length,
        present: presentCount,
        absent: absentCount,
        halfDay: halfDayCount,
        leave: leaveCount,
        weekOff: weekOffCount,
        holiday: holidayCount,
      },
      employees: employees.map((e) => ({
        id: e.id,
        name: e.name,
        employeeCode: e.employeeCode || `EMP-${e.id.substring(0, 4).toUpperCase()}`,
        department: e.department || "Sales",
        designation: e.designation || "Executive",
      })),
    });
  } catch (error: any) {
    console.error("GET /api/attendance error:", error);
    return NextResponse.json({ error: "Failed to fetch attendance records" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const body = await req.json();
    const defaultStore = await getDefaultStore();
    const currentUser = await getCurrentUser();

    // Check if Bulk operation or Single operation
    if (body.items && Array.isArray(body.items)) {
      const validation = bulkAttendanceSchema.safeParse(body);
      if (!validation.success) {
        const fieldErrors = validation.error.flatten().fieldErrors;
        const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Invalid bulk attendance format";
        return NextResponse.json({ error: firstErrMsg }, { status: 400 });
      }

      const { date, items } = validation.data;
      const targetDate = new Date(date);
      targetDate.setUTCHours(0, 0, 0, 0);

      // Validate every row BEFORE writing anything, so one bad row can never leave a half-saved sheet.
      const foundEmployees = await prisma.user.findMany({
        where: { id: { in: items.map((i) => i.userId) } },
        select: { id: true, name: true, storeId: true },
      });
      const employeeById = new Map(foundEmployees.map((e) => [e.id, e]));

      const prepared = [];
      for (const item of items) {
        const emp = employeeById.get(item.userId);
        if (!emp) continue;

        const noTimes = hasNoTimes(item.status);
        const checkIn = noTimes ? null : item.checkInTime || null;
        const checkOut = noTimes ? null : item.checkOutTime || null;

        let wHours = 0;
        if (checkIn && checkOut) {
          wHours = calculateWorkingHours(checkIn, checkOut);
          if (wHours === 0 && checkIn !== checkOut) {
            return NextResponse.json(
              { error: `Check-out time (${checkOut}) cannot be before check-in time (${checkIn}) for employee ${emp.name}. Nothing was saved.` },
              { status: 400 }
            );
          }
        }

        prepared.push({ emp, item, checkIn, checkOut, wHours });
      }

      // Write all rows atomically (upsert keeps one row per employee per day).
      const savedResults = await prisma.$transaction(
        prepared.map(({ emp, item, checkIn, checkOut, wHours }) =>
          prisma.attendance.upsert({
            where: { userId_date: { userId: item.userId, date: targetDate } },
            update: {
              status: item.status,
              checkInTime: checkIn,
              checkOutTime: checkOut,
              workingHours: wHours,
              notes: item.notes || null,
              createdById: currentUser?.id || null,
            },
            create: {
              storeId: emp.storeId || defaultStore.id,
              userId: item.userId,
              date: targetDate,
              status: item.status,
              checkInTime: checkIn,
              checkOutTime: checkOut,
              workingHours: wHours,
              notes: item.notes || null,
              createdById: currentUser?.id || null,
            },
          })
        )
      );

      try {
        if (currentUser) {
          await createAuditLog({
            userId: currentUser.id,
            module: "Attendance",
            action: "Bulk Attendance Marked",
            description: `Saved daily attendance for ${savedResults.length} employees on date ${date}`,
            referenceId: date,
          });
        }
      } catch (e) {
        console.error("Audit log error:", e);
      }

      return NextResponse.json({
        message: `Successfully marked attendance for ${savedResults.length} employees.`,
        count: savedResults.length,
      }, { status: 201 });
    }

    // Single Attendance Record POST
    const validation = singleAttendanceSchema.safeParse(body);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Invalid attendance request payload";
      return NextResponse.json({ error: firstErrMsg }, { status: 400 });
    }

    const data = validation.data;
    const emp = await prisma.user.findUnique({ where: { id: data.userId } });
    if (!emp) {
      return NextResponse.json({ error: "Selected employee not found." }, { status: 404 });
    }

    const targetDate = new Date(data.date);
    targetDate.setUTCHours(0, 0, 0, 0);

    const noTimes = hasNoTimes(data.status);
    const checkInTime = noTimes ? null : data.checkInTime || null;
    const checkOutTime = noTimes ? null : data.checkOutTime || null;

    let wHours = 0;
    if (checkInTime && checkOutTime) {
      wHours = calculateWorkingHours(checkInTime, checkOutTime);
      if (wHours === 0 && checkInTime !== checkOutTime) {
        return NextResponse.json(
          { error: `Check-out time (${checkOutTime}) cannot be before check-in time (${checkInTime}).` },
          { status: 400 }
        );
      }
    }

    // Upsert record (Prevents duplicates for userId + date)
    const record: any = await prisma.attendance.upsert({
      where: {
        userId_date: {
          userId: data.userId,
          date: targetDate,
        },
      },
      update: {
        status: data.status,
        checkInTime,
        checkOutTime,
        workingHours: wHours,
        notes: data.notes || null,
        createdById: currentUser?.id || null,
      },
      create: {
        storeId: emp.storeId || defaultStore.id,
        userId: data.userId,
        date: targetDate,
        status: data.status,
        checkInTime,
        checkOutTime,
        workingHours: wHours,
        notes: data.notes || null,
        createdById: currentUser?.id || null,
      },
      include: {
        user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true } },
      },
    });

    try {
      if (currentUser) {
        await createAuditLog({
          userId: currentUser.id,
          module: "Attendance",
          action: "Attendance Saved",
          description: `Marked attendance for employee "${emp.name}" (${emp.employeeCode}) as '${data.status}' for date ${data.date}`,
          referenceId: record.id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      id: record.id,
      date: new Date(record.date).toISOString().split("T")[0],
      userId: record.userId,
      employeeCode: record.user?.employeeCode || `EMP-${record.userId.substring(0, 4).toUpperCase()}`,
      employeeName: record.user?.name || emp.name,
      department: record.user?.department || "Sales",
      designation: record.user?.designation || "Executive",
      status: record.status,
      checkInTime: record.checkInTime || "",
      checkOutTime: record.checkOutTime || "",
      workingHours: Number(record.workingHours || 0),
      notes: record.notes || "",
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/attendance error:", error);
    return NextResponse.json({ error: "Failed to save attendance record" }, { status: 500 });
  }
}
