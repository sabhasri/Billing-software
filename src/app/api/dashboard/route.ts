import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { getAccess, getDashboard, getTransactions } from "@/lib/dashboard/getDashboard";
import type { ChartPeriod } from "@/lib/dashboard/types";

const PERIODS: ChartPeriod[] = ["daily", "weekly", "monthly", "custom"];

/** "2026-11-29" → local midnight, or undefined if it is not a real date. */
function parseDay(value: string | null): Date | undefined {
  const m = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export async function GET(req: NextRequest) {
  try {
    const user: any = await getCurrentUser();
    // getCurrentUser() substitutes an Admin ("system-fallback") when there is no real session.
    // Business figures must not be handed to a signed-out caller, so reject that case here.
    if (!user || user.sessionId === "system-fallback") {
      return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    }

    const store = user.storeId
      ? await prisma.store.findUnique({ where: { id: user.storeId } })
      : await prisma.store.findFirst();
    if (!store) {
      return NextResponse.json({ error: "No store is set up yet" }, { status: 404 });
    }

    const roleName = typeof user.role === "string" ? user.role : user.role?.name || "";
    const access = await getAccess(roleName);
    const params = req.nextUrl.searchParams;

    if (params.get("section") === "transactions") {
      if (!access.sales) {
        return NextResponse.json({ error: "Permission denied" }, { status: 403 });
      }
      const days = Number(params.get("days") ?? 0);
      return NextResponse.json(
        await getTransactions({
          storeId: store.id,
          userId: user.id,
          storeWide: access.storeWide,
          query: (params.get("q") || "").slice(0, 100),
          days: Number.isFinite(days) && days > 0 ? Math.min(days, 3650) : 0,
          page: Number(params.get("page")) || 1,
        })
      );
    }

    const requested = params.get("period") as ChartPeriod;
    const from = parseDay(params.get("from"));
    const to = parseDay(params.get("to"));
    // Keep custom ranges to at most two years.
    const safeFrom = from && to && to.getTime() - from.getTime() > 731 * 86400000 ? new Date(to.getTime() - 731 * 86400000) : from;

    return NextResponse.json(
      await getDashboard({
        storeId: store.id,
        userId: user.id,
        userName: user.name || "",
        access,
        period: PERIODS.includes(requested) ? requested : "daily",
        from: safeFrom,
        to,
      })
    );
  } catch (error: any) {
    console.error("GET Dashboard error:", error);
    return NextResponse.json({ error: "Failed to fetch dashboard data" }, { status: 500 });
  }
}
