import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { syncPendingPayments } from "@/lib/order-payment";

/** POST /api/admin/orders/sync-payments → cocokkan semua pesanan pending dengan Midtrans (admin). */
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.peran !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const result = await syncPendingPayments({}, 50);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Sync payments error:", error);
    return NextResponse.json({ error: "Gagal sinkron pembayaran" }, { status: 500 });
  }
}
