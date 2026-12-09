import { NextResponse } from "next/server";
import crypto from "crypto";
import { syncPendingPayments } from "@/lib/order-payment";

/**
 * Webhook Midtrans (Payment Notification URL). Set di dashboard Midtrans:
 *   Settings → Configuration → Payment Notification URL → https://<domain>/api/midtrans/notification
 * Tidak bisa dipanggil Midtrans ke localhost; untuk lokal, status tetap tersinkron saat daftar pesanan dibuka.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
  if (!body?.order_id || !serverKey) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  // Verifikasi signature: sha512(order_id + status_code + gross_amount + server_key)
  const expected = crypto
    .createHash("sha512")
    .update(`${body.order_id}${body.status_code}${body.gross_amount}${serverKey}`)
    .digest("hex");
  if (expected !== body.signature_key) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  // Status dicek ulang langsung ke Midtrans, bukan dari isi notifikasi
  const result = await syncPendingPayments({ order_id: String(body.order_id) }, 1);
  return NextResponse.json({ success: true, ...result });
}
