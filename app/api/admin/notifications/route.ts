import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getAdminNotifications } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/** GET /api/admin/notifications → { items, summary } untuk lonceng & halaman notifikasi admin. */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.peran !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    return NextResponse.json(await getAdminNotifications());
  } catch (error) {
    console.error("Notifications error:", error);
    return NextResponse.json({ error: "Gagal memuat notifikasi" }, { status: 500 });
  }
}
