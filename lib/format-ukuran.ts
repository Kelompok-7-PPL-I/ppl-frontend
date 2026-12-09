/**
 * Format ukuran produk dari kolom satuan_produk + unit_nama.
 * Di DB disimpan dalam satuan dasar (gr / ml) supaya bisa dihitung dengan takaran resep (gram),
 * tapi ditampilkan lebih enak dibaca: 1000 gr → 1 kg, 1500 ml → 1,5 liter.
 */
export function formatUkuran(satuan?: number | string | null, unit?: string | null): string {
  const n = Number(satuan);
  if (!Number.isFinite(n) || n <= 0) return "";
  const u = (unit || "gr").trim();
  const fmt = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 2 });
  if (u === "gr" && n >= 1000) return `${fmt(n / 1000)} kg`;
  if (u === "ml" && n >= 1000) return `${fmt(n / 1000)} liter`;
  return `${fmt(n)} ${u}`;
}
