// Untuk client component: hitung harga tampil dari baris produk Supabase (select *).
export function promoInfo(p: { harga: number | string; is_promo?: boolean | null; harga_promo?: number | string | null }) {
  const harga = Number(p.harga);
  const promo = p.harga_promo != null ? Number(p.harga_promo) : null;
  const active = !!p.is_promo && promo != null && promo > 0 && promo < harga;
  return {
    price: active ? (promo as number) : harga,
    original: active ? harga : null,
    discountPct: active ? Math.round((1 - (promo as number) / harga) * 100) : 0,
  };
}
