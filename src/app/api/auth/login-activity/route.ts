import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

function formatDuration(loginTime: Date, logoutTime: Date | null, status: string): string {
  if (status === "Failed") return "N/A (Failed)";
  if (!logoutTime) return "Active Now";
  const diffMs = logoutTime.getTime() - loginTime.getTime();
  if (diffMs <= 0) return "< 1 min";
  const diffMins = Math.floor(diffMs / (1000 * 60));
  if (diffMins < 60) return `${diffMins} min${diffMins === 1 ? "" : "s"}`;
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return `${hours} hr${hours === 1 ? "" : "s"} ${mins} min${mins === 1 ? "" : "s"}`;
}

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim().toLowerCase();
    const status = searchParams.get("status");
    const userId = searchParams.get("userId");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const exportFormat = searchParams.get("export");

    const where: any = {};

    if (status && status !== "All") {
      where.status = status;
    }

    if (userId) {
      where.userId = userId;
    }

    if (startDate || endDate) {
      where.loginTime = {};
      if (startDate) {
        where.loginTime.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.loginTime.lte = end;
      }
    }

    if (search) {
      where.OR = [
        { userName: { contains: search, mode: "insensitive" } },
        { emailAttempt: { contains: search, mode: "insensitive" } },
        { ipAddress: { contains: search, mode: "insensitive" } },
        { browser: { contains: search, mode: "insensitive" } },
        { device: { contains: search, mode: "insensitive" } },
        { os: { contains: search, mode: "insensitive" } },
        { location: { contains: search, mode: "insensitive" } },
      ];
    }

    const activities = await (prisma as any).loginActivity.findMany({
      where,
      orderBy: { loginTime: "desc" },
      take: exportFormat === "csv" ? 500 : 100,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: { select: { name: true } },
          },
        },
      },
    });

    const formatted = activities.map((a: any) => ({
      id: a.id,
      userId: a.userId,
      userName: a.userName || a.user?.name || "Unknown User",
      userEmail: a.emailAttempt || a.user?.email || "N/A",
      role: a.user?.role?.name || "System User",
      status: a.status,
      reason: a.reason || "N/A",
      ipAddress: a.ipAddress || "127.0.0.1",
      device: a.device || "Desktop",
      browser: a.browser || "Chrome",
      os: a.os || "Windows PC",
      location: a.location || "Localhost / Internal",
      loginTime: a.loginTime.toISOString(),
      logoutTime: a.logoutTime ? a.logoutTime.toISOString() : null,
      sessionDuration: formatDuration(a.loginTime, a.logoutTime, a.status),
      sessionId: a.sessionId,
    }));

    if (exportFormat === "csv") {
      const headers = [
        "ID",
        "User Name",
        "Email Attempt",
        "Role",
        "Status",
        "Reason",
        "Device",
        "Browser",
        "OS",
        "IP Address",
        "Location",
        "Login Time",
        "Logout Time",
        "Session Duration",
      ];

      const csvRows = [headers.join(",")];

      formatted.forEach((row: any) => {
        csvRows.push(
          [
            `"${row.id}"`,
            `"${row.userName.replace(/"/g, '""')}"`,
            `"${row.userEmail.replace(/"/g, '""')}"`,
            `"${row.role.replace(/"/g, '""')}"`,
            `"${row.status}"`,
            `"${row.reason.replace(/"/g, '""')}"`,
            `"${row.device}"`,
            `"${row.browser}"`,
            `"${row.os}"`,
            `"${row.ipAddress}"`,
            `"${row.location}"`,
            `"${row.loginTime}"`,
            `"${row.logoutTime || "Active Now"}"`,
            `"${row.sessionDuration}"`,
          ].join(",")
        );
      });

      return new NextResponse(csvRows.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="billmaster_login_activity_${new Date().toISOString().split("T")[0]}.csv"`,
        },
      });
    }

    // Stats
    const totalCount = formatted.length;
    const successCount = formatted.filter((f: any) => f.status === "Success").length;
    const failedCount = formatted.filter((f: any) => f.status === "Failed").length;
    const activeNowCount = formatted.filter((f: any) => f.status === "Success" && !f.logoutTime).length;

    return NextResponse.json({
      activities: formatted,
      stats: {
        totalCount,
        successCount,
        failedCount,
        activeNowCount,
      },
    });
  } catch (error: any) {
    console.error("GET Login Activity API error:", error);
    return NextResponse.json({ error: "Failed to fetch login activity records" }, { status: 500 });
  }
}
