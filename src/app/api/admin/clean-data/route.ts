import { NextRequest, NextResponse } from "next/server";
import { cleanBusinessData } from "@/lib/db/cleanBusinessData";
import { getCurrentUser } from "@/lib/currentUser";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const result = await cleanBusinessData();
    return NextResponse.json(result);
  } catch (error: any) {
    console.error("[POST /api/admin/clean-data]:", error);
    return NextResponse.json(
      { error: "Failed to clean business data", details: error.message },
      { status: 500 }
    );
  }
}
