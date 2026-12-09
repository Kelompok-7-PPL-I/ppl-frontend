import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

/** Kembalikan response 401/403 kalau bukan admin, atau null kalau boleh lanjut. */
export async function requireAdmin(): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.peran !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}
