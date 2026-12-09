import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import { getMidtransState } from "@/lib/midtrans";
import { PAYMENT_EXPIRY_HOURS, updateOrderWithStock } from "@/lib/order-payment";

/**
 * POST /api/orders/[id]/pay → { token, redirect_url } untuk melanjutkan pembayaran pesanan "pending".
 * Dipakai tombol "Bayar Sekarang" di Pesanan Saya (mis. setelah popup Midtrans ditutup).
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const order = await prisma.pesanan.findFirst({
    where: { id_pesanan: Number(id), id_user: userId },
    select: { id_pesanan: true, order_id: true, status_pembayaran: true, order_status: true, snap_token: true, tanggal_pesanan: true },
  });
  if (!order) return NextResponse.json({ error: "Pesanan tidak ditemukan" }, { status: 404 });
  if (order.order_status === "dibatalkan") {
    return NextResponse.json({ error: "Pesanan sudah dibatalkan" }, { status: 409 });
  }
  if (order.status_pembayaran.toLowerCase() !== "pending") {
    return NextResponse.json({ error: "Pesanan ini tidak menunggu pembayaran" }, { status: 409 });
  }

  // Cek dulu ke Midtrans: mungkin sudah dibayar, atau sudah kedaluwarsa
  const state = await getMidtransState(order.order_id);
  if (state === "paid") {
    await updateOrderWithStock(order.id_pesanan, { status_pembayaran: "dibayar", order_status: "dikemas" });
    return NextResponse.json({ error: "Pembayaran pesanan ini sudah masuk 🎉", paid: true }, { status: 409 });
  }
  const expired =
    state === "failed" ||
    Date.now() - order.tanggal_pesanan.getTime() > PAYMENT_EXPIRY_HOURS * 36e5;
  if (expired) {
    await updateOrderWithStock(order.id_pesanan, { status_pembayaran: "gagal" });
    return NextResponse.json(
      { error: "Waktu pembayaran sudah habis. Silakan pesan ulang.", expired: true },
      { status: 410 }
    );
  }
  if (!order.snap_token) {
    return NextResponse.json(
      { error: "Link pembayaran pesanan lama ini tidak tersimpan. Batalkan lalu pesan ulang ya." },
      { status: 409 }
    );
  }

  const host = process.env.MIDTRANS_IS_PRODUCTION === "true" ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com";
  return NextResponse.json({
    token: order.snap_token,
    redirect_url: `${host}/snap/v4/redirection/${order.snap_token}`,
  });
}
