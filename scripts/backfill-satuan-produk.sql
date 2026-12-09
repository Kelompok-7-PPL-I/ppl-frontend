-- Sekali jalan (Supabase SQL Editor): pindahkan ukuran/berat yang masih ditulis di deskripsi
-- (format "Per 1 kg - ...", "Per 250 gr - ...") ke kolom satuan_produk + unit_nama.
-- Cek dulu hasil SELECT-nya sebelum menjalankan UPDATE.

WITH parsed AS (
  SELECT
    id_produk,
    deskripsi,
    replace((regexp_match(deskripsi, '^\s*per\s+([0-9]+(?:[.,][0-9]+)?)\s*([a-zA-Z]+)', 'i'))[1], ',', '.')::numeric AS n,
    lower((regexp_match(deskripsi, '^\s*per\s+([0-9]+(?:[.,][0-9]+)?)\s*([a-zA-Z]+)', 'i'))[2]) AS u
  FROM public.produk
  WHERE deskripsi ~* '^\s*per\s+[0-9]'
),
normalized AS (
  SELECT
    id_produk,
    deskripsi,
    -- Simpan dalam satuan dasar (gr / ml): halaman resep menghitung takaran_resep (gram) / satuan_produk.
    -- Tampilan 1000 gr → "1 kg" diurus lib/format-ukuran.ts
    CASE
      WHEN u IN ('kg', 'l', 'liter', 'ltr') THEN round(n * 1000)
      ELSE round(n)
    END::int AS satuan,
    CASE
      WHEN u IN ('g', 'gram', 'gr', 'kg')   THEN 'gr'
      WHEN u IN ('ml', 'l', 'liter', 'ltr') THEN 'ml'
      ELSE u
    END AS unit
  FROM parsed
)
-- 1) Pratinjau
SELECT id_produk, satuan, unit, left(deskripsi, 60) AS deskripsi FROM normalized ORDER BY id_produk;

-- 2) Kalau pratinjau sudah benar, jalankan ini:
-- UPDATE public.produk p
-- SET satuan_produk = n.satuan, unit_nama = n.unit
-- FROM normalized n
-- WHERE p.id_produk = n.id_produk;
-- (WITH parsed/normalized di atas ikut di-copy bersama UPDATE-nya)

-- 3) Opsional: buang awalan "Per X unit - " dari deskripsi supaya tidak dobel
-- UPDATE public.produk
-- SET deskripsi = regexp_replace(deskripsi, '^\s*per\s+[0-9]+(?:[.,][0-9]+)?\s*[a-zA-Z]+\s*-\s*', '', 'i')
-- WHERE deskripsi ~* '^\s*per\s+[0-9]+(?:[.,][0-9]+)?\s*[a-zA-Z]+\s*-';
