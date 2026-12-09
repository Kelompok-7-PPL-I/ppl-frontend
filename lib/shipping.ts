// Satu sumber daftar ongkir: dipakai halaman checkout (tampilan) dan API checkout (validasi).
export const SHIPPING_OPTIONS = [
  { id: 0, name: "JNE - Reguler", price: 15000, desc: "Tiba 2–3 hari" },
  { id: 1, name: "J&T Express", price: 12000, desc: "Tiba 2–3 hari" },
  { id: 2, name: "Same Day", price: 25000, desc: "Tiba hari ini (pesan sebelum 15.00)" },
  { id: 3, name: "Instant", price: 35000, desc: "Tiba ±3 jam — pas buat langsung masak" },
];

export const ALLOWED_SHIPPING_COSTS = SHIPPING_OPTIONS.map((o) => o.price);
