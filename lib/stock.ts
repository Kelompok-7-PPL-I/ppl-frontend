import { isPaidStatus } from "@/lib/interactions/server";

export { LOW_STOCK_THRESHOLD } from "@/lib/stock-config";

export type StockLine = { id_produk: number; kuantitas: number };

/**
 * Pesanan memotong stok hanya kalau sudah dibayar dan tidak dibatalkan.
 * Pesanan pending tidak memotong stok, supaya checkout yang ditinggal tidak "mengunci" barang.
 */
export const countsAgainstStock = (statusPembayaran?: string | null, orderStatus?: string | null) =>
  isPaidStatus(statusPembayaran) && (orderStatus ?? "").toLowerCase() !== "dibatalkan";

const sumByProduct = (lines: StockLine[]) => {
  const map = new Map<number, number>();
  for (const l of lines) {
    const qty = Number(l.kuantitas) || 0;
    if (!l.id_produk || qty <= 0) continue;
    map.set(l.id_produk, (map.get(l.id_produk) ?? 0) + qty);
  }
  return map;
};

/**
 * Selisih stok yang harus dipotong per produk ketika "jejak" pesanan berubah dari before ke after.
 * Nilai positif = stok berkurang, negatif = stok dikembalikan.
 */
export function stockDelta(before: StockLine[], after: StockLine[]) {
  const b = sumByProduct(before);
  const a = sumByProduct(after);
  const delta = new Map<number, number>();
  for (const id of new Set([...b.keys(), ...a.keys()])) {
    const d = (a.get(id) ?? 0) - (b.get(id) ?? 0);
    if (d !== 0) delta.set(id, d);
  }
  return delta;
}

type RawExecutor = { $executeRaw: (query: TemplateStringsArray, ...values: any[]) => Promise<number> };

/** Terapkan selisih stok. Stok tidak pernah dibuat negatif. */
export async function applyStockDelta(db: RawExecutor, delta: Map<number, number>) {
  for (const [idProduk, d] of delta) {
    await db.$executeRaw`UPDATE "public"."produk" SET "stok" = GREATEST("stok" - ${d}::int, 0) WHERE "id_produk" = ${idProduk}::int`;
  }
}
