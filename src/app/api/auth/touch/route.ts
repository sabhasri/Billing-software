import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie, verifySessionToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const token = await getSessionCookie();
    if (!token) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const payload = await verifySessionToken(token);
    if (!payload?.sessionId) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    // Touch lastActivity timestamp in PostgreSQL
    await prisma.session.update({
      where: { id: payload.sessionId },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({ success: true, timestamp: new Date().toISOString() });
  } catch (error: any) {
    return NextResponse.json({ error: "Session touch failed" }, { status: 401 });
  }
}
