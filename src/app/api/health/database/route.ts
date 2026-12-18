import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    // Attempt a simple connection check via raw query
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json({
      status: "healthy",
      database: "billmaster",
      provider: "postgresql",
      prisma: "connected"
    });
  } catch (error: any) {
    console.error("Database connection check failed:", error);
    return NextResponse.json(
      {
        status: "failed",
        error: error.message || "Database connection failure",
        code: error.code || "CONNECTION_ERROR",
        details: error.stack || String(error)
      },
      { status: 500 }
    );
  }
}
