import { prisma } from "@/lib/prisma";

/**
 * Harga promo disimpan di kolom produk.harga_promo (dibaca lewat SQL mentah supaya tidak bergantung
 * pada `prisma generate`). Harga efektif = harga_promo kalau produk ditandai promo dan harga promonya valid.
 */
export async function getPromoPrices(ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  const unique = [...new Set(ids)].filter((n) => Number.isInteger(n));
  if (unique.length === 0) return map;
  const rows = await prisma.$queryRaw<{ id_produk: number; harga_promo: unknown }[]>`
    SELECT id_produk, harga_promo FROM "public"."produk"
    WHERE id_produk = ANY(${unique}::int[]) AND is_promo = true AND harga_promo IS NOT NULL`;
  for (const r of rows) map.set(r.id_produk, Number(r.harga_promo));
  return map;
}

export const effectivePrice = (harga: number, promo?: number | null) =>
  promo != null && promo > 0 && promo < harga ? promo : harga;
