import { prisma } from "@/lib/prisma";
import { LOW_STOCK_THRESHOLD } from "@/lib/stock-config";
import type { AdminNotification, NotificationSummary } from "@/lib/notifications-shared";

const rupiah = (n: number) => "Rp" + n.toLocaleString("id-ID");

/** Pesanan yang lunas tapi belum diproses lebih dari ini dianggap prioritas tinggi. */
const ORDER_URGENT_HOURS = 24;

/**
 * Notifikasi admin dihitung dari kondisi data saat ini (bukan log event),
 * jadi otomatis hilang begitu ditindaklanjuti:
 * - pesanan lunas yang masih "dikemas" → hilang saat diubah ke "dikirim"
 * - stok habis / menipis → hilang saat stok ditambah
 */
export async function getAdminNotifications(): Promise<{
  items: AdminNotification[];
  summary: NotificationSummary;
}> {
  const [orders, products] = await Promise.all([
    prisma.pesanan.findMany({
      where: {
        status_pembayaran: { in: ["dibayar", "Dibayar", "settlement", "capture"] },
        order_status: "dikemas",
      },
      select: {
        id_pesanan: true,
        order_id: true,
        tanggal_pesanan: true,
        total_harga: true,
        pengguna: { select: { nama: true, email: true } },
        item_pesanan: { select: { kuantitas: true } },
      },
      orderBy: { tanggal_pesanan: "desc" },
    }),
    prisma.produk.findMany({
      where: { stok: { lte: LOW_STOCK_THRESHOLD } },
      select: { id_produk: true, nama_produk: true, stok: true },
      orderBy: { stok: "asc" },
    }),
  ]);

  const now = Date.now();
  const items: AdminNotification[] = [];

  for (const o of orders) {
    const qty = o.item_pesanan.reduce((s, i) => s + i.kuantitas, 0);
    const ageHours = (now - o.tanggal_pesanan.getTime()) / 36e5;
    items.push({
      id: `order-${o.id_pesanan}`,
      type: "pesanan_baru",
      priority: ageHours > ORDER_URGENT_HOURS ? "tinggi" : "sedang",
      title: `Pesanan #${o.id_pesanan} perlu dikemas`,
      message: `${o.pengguna?.nama || o.pengguna?.email || "Pembeli"} • ${qty} item • ${rupiah(Number(o.total_harga))}`,
      href: `/admin/orders/edit/${o.id_pesanan}`,
      createdAt: o.tanggal_pesanan.toISOString(),
    });
  }

  for (const p of products) {
    const habis = p.stok <= 0;
    items.push({
      id: `stock-${p.id_produk}`,
      type: habis ? "stok_habis" : "stok_menipis",
      priority: habis ? "tinggi" : "sedang",
      title: habis ? `${p.nama_produk} habis` : `${p.nama_produk} menipis`,
      message: habis ? "Stok 0 — produk tidak bisa dibeli" : `Sisa ${p.stok} (batas ${LOW_STOCK_THRESHOLD})`,
      href: `/admin/products?stok=menipis&q=${encodeURIComponent(p.nama_produk)}`,
      createdAt: null,
    });
  }

  const summary: NotificationSummary = {
    pesanan_baru: items.filter((i) => i.type === "pesanan_baru").length,
    stok_habis: items.filter((i) => i.type === "stok_habis").length,
    stok_menipis: items.filter((i) => i.type === "stok_menipis").length,
    total: items.length,
  };

  return { items, summary };
}
