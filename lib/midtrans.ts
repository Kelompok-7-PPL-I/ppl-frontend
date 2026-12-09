// Verifikasi pembayaran ke Midtrans dari server (Core API: GET /v2/{order_id}/status).
// Environment mengikuti MIDTRANS_IS_PRODUCTION; pastikan sama dengan Snap di app/api/checkout/route.ts.

const baseUrl = () =>
  process.env.MIDTRANS_IS_PRODUCTION === "true" ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";

/**
 * Status transaksi di Midtrans, diringkas:
 * - "paid"      → settlement, atau capture yang lolos fraud check
 * - "pending"   → masih menunggu pembayaran (atau capture yang sedang di-challenge)
 * - "failed"    → expire / cancel / deny / failure
 * - "not_found" → transaksi belum tercatat di Midtrans (pembeli belum memilih metode bayar)
 * - null        → Midtrans tidak bisa dihubungi (jangan ubah apa pun)
 */
export type MidtransState = "paid" | "pending" | "failed" | "not_found";

export async function getMidtransState(orderId: string): Promise<MidtransState | null> {
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
  if (!serverKey) return null;

  try {
    const res = await fetch(`${baseUrl()}/v2/${encodeURIComponent(orderId)}/status`, {
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
      },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!data) return null;
    if (data.status_code === "404") return "not_found";

    switch (data.transaction_status) {
      case "settlement":
        return "paid";
      case "capture":
        if (data.fraud_status === "deny") return "failed";
        if (data.fraud_status === "challenge") return "pending";
        return "paid";
      case "pending":
      case "authorize":
        return "pending";
      case "expire":
      case "cancel":
      case "deny":
      case "failure":
        return "failed";
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/**
 * `true` = lunas, `false` = belum lunas / transaksi tidak ditemukan,
 * `null` = tidak bisa menghubungi Midtrans (jangan dianggap lunas).
 */
export async function isMidtransPaid(orderId: string): Promise<boolean | null> {
  const state = await getMidtransState(orderId);
  return state === null ? null : state === "paid";
}

/**
 * Hentikan transaksi pending di Midtrans supaya tidak bisa dibayar lagi (dipakai saat pesanan dibatalkan).
 * `true` = berhasil / transaksi memang belum ada, `false` = gagal / Midtrans tidak bisa dihubungi.
 */
export async function expireMidtransTransaction(orderId: string): Promise<boolean> {
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();
  if (!serverKey) return false;
  try {
    const res = await fetch(`${baseUrl()}/v2/${encodeURIComponent(orderId)}/expire`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
      },
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    // 407 = sudah expire, 404 = transaksi belum pernah dibuat (pembeli belum pilih metode bayar)
    return ["200", "407", "404"].includes(String(data?.status_code));
  } catch {
    return false;
  }
}
