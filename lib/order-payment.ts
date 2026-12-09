import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getMidtransState } from "@/lib/midtrans";
import { isPaidStatus, recordPurchaseInteractions } from "@/lib/interactions/server";
import { applyStockDelta, countsAgainstStock, stockDelta } from "@/lib/stock";

/** Batas waktu bayar Snap. Dipakai juga di parameter `expiry` saat checkout. */
export const PAYMENT_EXPIRY_HOURS = 24;

/**
 * Ubah pesanan + sesuaikan stok dalam satu transaksi.
 * Stok dipotong saat pesanan jadi lunas, dan dikembalikan kalau pesanan lunas dibatalkan / jadi belum lunas.
 * Saat baru lunas: keranjang produk tersebut dikosongkan dan pembelian dicatat untuk rekomendasi.
 */
export async function updateOrderWithStock(idPesanan: number, data: Prisma.PesananUpdateInput) {
  const before = await prisma.pesanan.findUnique({
    where: { id_pesanan: idPesanan },
    select: { status_pembayaran: true, order_status: true },
  });
  if (!before) throw new Error("Pesanan tidak ditemukan");

  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.pesanan.update({
      where: { id_pesanan: idPesanan },
      data,
      include: { item_pesanan: true },
    });

    const lines = order.item_pesanan.map((i) => ({ id_produk: i.id_produk, kuantitas: i.kuantitas }));
    const beforeLines = countsAgainstStock(before.status_pembayaran, before.order_status) ? lines : [];
    const afterLines = countsAgainstStock(order.status_pembayaran, order.order_status) ? lines : [];
    await applyStockDelta(tx, stockDelta(beforeLines, afterLines));

    return order;
  });

  const becamePaid = !isPaidStatus(before.status_pembayaran) && isPaidStatus(updated.status_pembayaran);
  if (becamePaid) {
    const productIds = updated.item_pesanan.map((item) => item.id_produk);
    if (productIds.length > 0) {
      await prisma.keranjang.deleteMany({
        where: { id_user: updated.id_user, id_produk: { in: productIds } },
      });
    }
    await recordPurchaseInteractions(updated.id_user, productIds);
  }

  return { order: updated, becamePaid };
}

/**
 * Cocokkan pesanan yang masih "pending" dengan status di Midtrans:
 * - lunas di Midtrans               → "dibayar" (+ order_status "dikemas", stok dipotong)
 * - expire / cancel / deny / failure → "gagal"
 * - belum tercatat di Midtrans dan sudah lewat batas waktu bayar → "gagal"
 * Pesanan buatan admin (order_id "ADMIN-...") tidak lewat Midtrans, jadi dilewati.
 * Dipanggil saat daftar pesanan dibuka dan dari webhook Midtrans.
 */
export async function syncPendingPayments(where: Prisma.PesananWhereInput = {}, max = 20) {
  const pending = await prisma.pesanan.findMany({
    where: {
      AND: [
        where,
        { status_pembayaran: { equals: "pending", mode: "insensitive" } },
        { OR: [{ order_status: null }, { order_status: { not: "dibatalkan" } }] },
        { NOT: { order_id: { startsWith: "ADMIN-" } } },
      ],
    },
    select: { id_pesanan: true, order_id: true, tanggal_pesanan: true },
    orderBy: { tanggal_pesanan: "asc" },
    take: max,
  });

  const expiryMs = PAYMENT_EXPIRY_HOURS * 60 * 60 * 1000;
  let changed = 0;

  await Promise.all(
    pending.map(async (o) => {
      const state = await getMidtransState(o.order_id);
      if (state === null || state === "pending") return;

      try {
        if (state === "paid") {
          await updateOrderWithStock(o.id_pesanan, { status_pembayaran: "dibayar", order_status: "dikemas" });
          changed++;
        } else if (state === "failed") {
          await updateOrderWithStock(o.id_pesanan, { status_pembayaran: "gagal" });
          changed++;
        } else if (state === "not_found") {
          if (Date.now() - new Date(o.tanggal_pesanan).getTime() > expiryMs) {
            await updateOrderWithStock(o.id_pesanan, { status_pembayaran: "gagal" });
            changed++;
          }
        }
      } catch (e) {
        console.error("Sync pembayaran gagal untuk", o.order_id, e);
      }
    })
  );

  return { checked: pending.length, changed };
}
