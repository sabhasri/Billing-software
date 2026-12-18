import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;
    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 500 });

    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "100");
    const skip = (page - 1) * limit;

    const userQuery = searchParams.get("user") || "";
    const moduleQuery = searchParams.get("module") || "";
    const actionQuery = searchParams.get("action") || "";
    const searchQuery = searchParams.get("search") || searchParams.get("query") || "";
    const startDateStr = searchParams.get("startDate");
    const endDateStr = searchParams.get("endDate");

    const where: any = { storeId: store.id };
    const andConditions: any[] = [];

    if (userQuery) {
      andConditions.push({
        userName: { contains: userQuery, mode: "insensitive" }
      });
    }
    if (actionQuery) {
      andConditions.push({
        action: { contains: actionQuery, mode: "insensitive" }
      });
    }
    if (moduleQuery) {
      andConditions.push({
        OR: [
          { module: { equals: moduleQuery, mode: "insensitive" } },
          { details: { contains: `[${moduleQuery}]`, mode: "insensitive" } }
        ]
      });
    }
    if (searchQuery) {
      andConditions.push({
        OR: [
          { userName: { contains: searchQuery, mode: "insensitive" } },
          { action: { contains: searchQuery, mode: "insensitive" } },
          { details: { contains: searchQuery, mode: "insensitive" } },
          { description: { contains: searchQuery, mode: "insensitive" } }
        ]
      });
    }
    if (startDateStr || endDateStr) {
      const dateCond: any = {};
      if (startDateStr) {
        dateCond.gte = new Date(startDateStr);
      }
      if (endDateStr) {
        const end = new Date(endDateStr);
        end.setHours(23, 59, 59, 999);
        dateCond.lte = end;
      }
      andConditions.push({ timestamp: dateCond });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { timestamp: "desc" },
        skip,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    const mapped = logs.map((l) => {
      const date = new Date(l.timestamp);
      const formattedDate = date.toLocaleString("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });

      return {
        id: l.id,
        timestamp: formattedDate,
        user: l.userName,
        role: l.roleName,
        module: l.module,
        action: l.action,
        description: l.description || l.details || "",
        details: l.details || "",
        referenceId: l.referenceId || "",
        metadata: l.metadata || "",
        ipAddress: l.ipAddress || "",
      };
    });

    // If explicit query parameters are supplied, return detailed pagination payload.
    // Otherwise, return direct array for backward compatibility with the existing UI.
    if (
      searchParams.has("page") ||
      searchParams.has("limit") ||
      searchParams.has("user") ||
      searchParams.has("module") ||
      searchParams.has("action") ||
      searchParams.has("search") ||
      searchParams.has("query") ||
      searchParams.has("startDate") ||
      searchParams.has("endDate")
    ) {
      return NextResponse.json({
        logs: mapped,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      });
    }

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Audit logs error:", error);
    return NextResponse.json({ error: "Failed to fetch audit logs" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }
    const body = await req.json();
    const { module, action, description, referenceId, metadata } = body;

    const log = await createAuditLog({
      userId: user.id,
      module,
      action,
      description,
      referenceId,
      metadata,
    });

    return NextResponse.json({ success: true, log });
  } catch (error: any) {
    console.error("POST Audit log error:", error);
    return NextResponse.json({ error: "Failed to create audit log" }, { status: 500 });
  }
}
