import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated. No active session." }, { status: 401 });
    }
    return NextResponse.json(user, { status: 200 });
  } catch (error: any) {
    console.error("GET Current User API error:", error);
    return NextResponse.json({ error: "Failed to retrieve current user session." }, { status: 500 });
  }
}
