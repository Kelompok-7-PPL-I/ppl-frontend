/**
 * UNIT TEST 9 — Products Admin CRUD (GET/POST/PUT/DELETE /api/products)
 * File sumber : app/api/products/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock prisma. Panggil handler langsung tanpa auth
 *               (route ini tidak ada auth guard — ini juga diverifikasi di TC).
 *
 * Jalur kode yang diuji:
 *   [GET]    Ambil semua produk, diurutkan id_produk desc
 *            DB kosong → return array kosong
 *            DB error → 500
 *   [POST]   Field dipetakan benar (nama→nama_produk, gambar→gambar_url)
 *            harga & stok dikonversi ke Number
 *            DB error → 500
 *   [PUT]    id, nama, harga, stok, deskripsi, gambar → update produk
 *            DB error → 500
 *   [DELETE] id valid → hapus produk → { success: true }
 *            id tidak ada → error 500 (throw from inside try-catch)
 *            DB error → 500
 */

// ─── Mock eksternal dependency ────────────────────────────────────────────────

jest.mock("next-auth", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("@/app/api/auth/[...nextauth]/route", () => ({
  authOptions: {},
}));

jest.mock("@/lib/recommendation/vectorizer", () => ({
  vectorizeProduct: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    produk: {
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
  },
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { GET, POST, PUT, DELETE } from "@/app/api/products/route";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { vectorizeProduct } from "@/lib/recommendation/vectorizer";

const ADMIN_SESSION = { user: { id: "admin-1", peran: "admin" } };

// Default: login sebagai admin, query promo kosong
beforeEach(() => {
  (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
  (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);
  (prisma.$executeRaw as jest.Mock).mockResolvedValue(1);
  (vectorizeProduct as jest.Mock).mockResolvedValue(undefined);
});

// ─── Helper ───────────────────────────────────────────────────────────────────

function makeRequest(method: string, url: string, body?: Record<string, unknown>): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const MOCK_PRODUCT = {
  id_produk: 1,
  nama_produk: "Beras Putih",
  harga: 25000,
  stok: 100,
  deskripsi: "Beras premium",
  gambar_url: "https://storage.example.com/beras.jpg",
};

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 9A — GET /api/products
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 9A — GET /api/products", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-1: DB kosong → return array kosong
  test("TC-1: DB kosong → return array kosong []", async () => {
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual([]);
  });

  // TC-2: DB ada produk → return list + diurutkan id_produk desc (verifikasi orderBy)
  test("TC-2: ada produk → findMany dipanggil dengan orderBy id_produk desc", async () => {
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([MOCK_PRODUCT]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toHaveLength(1);
    expect(prisma.produk.findMany).toHaveBeenCalledWith({
      orderBy: { id_produk: "desc" },
    });
    expect(body[0].harga_promo).toBeNull();
  });

  test("TC-2b: produk punya harga promo → harga_promo digabung ke response", async () => {
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([MOCK_PRODUCT]);
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id_produk: 1, harga_promo: "20000" }]);

    const res = await GET();
    const body = await res.json();

    expect(body[0].harga_promo).toBe(20000);
  });

  // TC-3: DB error → 500
  test("TC-3: DB error → status 500 dengan pesan error", async () => {
    (prisma.produk.findMany as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await GET();
    expect(res.status).toBe(500);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 9B — POST /api/products
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 9B — POST /api/products (Tambah Produk)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-4: Field dipetakan benar (nama → nama_produk, gambar → gambar_url)
  test("TC-4: field body dipetakan ke kolom DB yang benar (nama→nama_produk, gambar→gambar_url)", async () => {
    (prisma.produk.create as jest.Mock).mockResolvedValue(MOCK_PRODUCT);

    const req = makeRequest("POST", "http://localhost/api/products", {
      nama: "Beras Putih",
      harga: "25000",
      stok: "100",
      deskripsi: "Beras premium",
      gambar: "https://storage.example.com/beras.jpg",
    });

    await POST(req);

    expect(prisma.produk.create).toHaveBeenCalledWith({
      data: {
        is_promo: false,
        nama_produk: "Beras Putih",
        harga: 25000,
        stok: 100,
        deskripsi: "Beras premium",
        gambar_url: "https://storage.example.com/beras.jpg",
      },
    });
  });

  // TC-5: harga & stok dikonversi ke Number (dari string body)
  test("TC-5: harga dan stok dari string → dikonversi ke Number sebelum disimpan", async () => {
    (prisma.produk.create as jest.Mock).mockResolvedValue(MOCK_PRODUCT);

    const req = makeRequest("POST", "http://localhost/api/products", {
      nama: "Jagung",
      harga: "15000",   // string
      stok: "50",       // string
      deskripsi: "",
      gambar: null,
    });

    await POST(req);

    const createCall = (prisma.produk.create as jest.Mock).mock.calls[0][0];
    expect(typeof createCall.data.harga).toBe("number");
    expect(typeof createCall.data.stok).toBe("number");
    expect(createCall.data.harga).toBe(15000);
    expect(createCall.data.stok).toBe(50);
  });

  // TC-6: Simpan sukses → return produk baru (200)
  test("TC-6: simpan sukses → return produk yang baru dibuat", async () => {
    (prisma.produk.create as jest.Mock).mockResolvedValue(MOCK_PRODUCT);

    const req = makeRequest("POST", "http://localhost/api/products", {
      nama: "Beras Putih",
      harga: 25000,
      stok: 100,
      deskripsi: "Beras premium",
      gambar: "https://storage.example.com/beras.jpg",
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.nama_produk).toBe("Beras Putih");
  });

  // TC-7: DB error → 500 dengan pesan "Gagal simpan"
  test("TC-7: DB error → status 500 dengan pesan dimulai 'Gagal simpan'", async () => {
    (prisma.produk.create as jest.Mock).mockRejectedValue(new Error("unique constraint"));

    const req = makeRequest("POST", "http://localhost/api/products", {
      nama: "Beras",
      harga: 1000,
      stok: 10,
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toMatch(/Gagal simpan/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 9C — PUT /api/products
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 9C — PUT /api/products (Update Produk)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-8: Update sukses → prisma.update dipanggil dengan id yang benar
  test("TC-8: update sukses → prisma.update dipanggil dengan where id_produk yang benar", async () => {
    (prisma.produk.update as jest.Mock).mockResolvedValue({
      ...MOCK_PRODUCT, nama_produk: "Beras Merah",
    });

    const req = makeRequest("PUT", "http://localhost/api/products", {
      id: "1",
      nama: "Beras Merah",
      harga: "30000",
      stok: "80",
      deskripsi: "Beras merah organik",
      gambar: "https://storage.example.com/berasmerah.jpg",
    });

    await PUT(req);

    expect(prisma.produk.update).toHaveBeenCalledWith({
      where: { id_produk: 1 },
      data: {
        is_promo: false,
        nama_produk: "Beras Merah",
        harga: 30000,
        stok: 80,
        deskripsi: "Beras merah organik",
        gambar_url: "https://storage.example.com/berasmerah.jpg",
      },
    });
  });

  // TC-9: Update sukses → return produk terupdate
  test("TC-8b: is_promo true & harga_promo < harga → is_promo aktif disimpan", async () => {
    (prisma.produk.update as jest.Mock).mockResolvedValue(MOCK_PRODUCT);

    await PUT(makeRequest("PUT", "http://localhost/api/products", {
      id: 1, nama: "X", harga: 30000, stok: 5, is_promo: true, harga_promo: 20000,
    }));

    expect(
      (prisma.produk.update as jest.Mock).mock.calls[0][0].data.is_promo
    ).toBe(true);
  });

  test("TC-9: update sukses → return produk yang sudah diupdate", async () => {
    const updated = { ...MOCK_PRODUCT, nama_produk: "Beras Merah" };
    (prisma.produk.update as jest.Mock).mockResolvedValue(updated);

    const req = makeRequest("PUT", "http://localhost/api/products", {
      id: "1", nama: "Beras Merah", harga: 30000, stok: 80,
    });

    const res = await PUT(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.nama_produk).toBe("Beras Merah");
  });

  // TC-10: DB error → 500 dengan pesan "Gagal update"
  test("TC-10: DB error → status 500 dengan pesan dimulai 'Gagal update'", async () => {
    (prisma.produk.update as jest.Mock).mockRejectedValue(new Error("record not found"));

    const req = makeRequest("PUT", "http://localhost/api/products", {
      id: "999", nama: "X", harga: 0, stok: 0,
    });

    const res = await PUT(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toMatch(/Gagal update/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 9D — DELETE /api/products
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 9D — DELETE /api/products (Hapus Produk)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-11: id valid → prisma.delete dipanggil dan return { success: true }
  test("TC-11: id valid → prisma.delete dipanggil dengan id_produk, return { success: true }", async () => {
    (prisma.produk.delete as jest.Mock).mockResolvedValue({});

    const req = makeRequest("DELETE", "http://localhost/api/products?id=1");
    const res = await DELETE(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(prisma.produk.delete).toHaveBeenCalledWith({
      where: { id_produk: 1 },
    });
  });

  // TC-12: id tidak ada di query param → error "ID tidak valid" → 500
  test("TC-12: query param id tidak ada → throw 'ID tidak valid' → status 500", async () => {
    const req = makeRequest("DELETE", "http://localhost/api/products"); // tanpa ?id

    const res = await DELETE(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toMatch(/Gagal menghapus/);
    expect(prisma.produk.delete).not.toHaveBeenCalled();
  });

  // TC-13: DB error (produk tidak ditemukan) → 500
  test("TC-13: DB error saat delete → status 500 dengan pesan 'Gagal menghapus'", async () => {
    (prisma.produk.delete as jest.Mock).mockRejectedValue(new Error("record not found"));

    const req = makeRequest("DELETE", "http://localhost/api/products?id=999");
    const res = await DELETE(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toMatch(/Gagal menghapus/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 9E — Otorisasi admin (POST/PUT/DELETE)
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 9E — Guard admin pada POST/PUT/DELETE", () => {
  const body = { nama: "X", harga: 1000, stok: 1 };

  test("TC-14: tidak login → 401 pada POST, PUT, DELETE", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    expect((await POST(makeRequest("POST", "http://localhost/api/products", body))).status).toBe(401);
    expect((await PUT(makeRequest("PUT", "http://localhost/api/products", { id: 1, ...body }))).status).toBe(401);
    expect((await DELETE(makeRequest("DELETE", "http://localhost/api/products?id=1"))).status).toBe(401);
    expect(prisma.produk.create).not.toHaveBeenCalled();
    expect(prisma.produk.update).not.toHaveBeenCalled();
    expect(prisma.produk.delete).not.toHaveBeenCalled();
  });

  test("TC-15: login sebagai bukan admin → 403", async () => {
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: "u1", peran: "customer" } });

    expect((await POST(makeRequest("POST", "http://localhost/api/products", body))).status).toBe(403);
    expect((await PUT(makeRequest("PUT", "http://localhost/api/products", { id: 1, ...body }))).status).toBe(403);
    expect((await DELETE(makeRequest("DELETE", "http://localhost/api/products?id=1"))).status).toBe(403);
    expect(prisma.produk.create).not.toHaveBeenCalled();
  });

  test("TC-16: simpan sukses → vector produk di-refresh; gagal vectorize tidak menggagalkan simpan", async () => {
    (prisma.produk.create as jest.Mock).mockResolvedValue(MOCK_PRODUCT);
    (vectorizeProduct as jest.Mock).mockRejectedValue(new Error("vector gagal"));
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(makeRequest("POST", "http://localhost/api/products", body));

    expect(res.status).toBe(200);
    expect(vectorizeProduct).toHaveBeenCalledWith(1);
    spy.mockRestore();
  });
});


// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 9 (lanjutan) — helper optionalId / sizeFields / relationFields
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 9E — normalisasi field ukuran & relasi (lewat POST)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
    (prisma.$executeRaw as jest.Mock).mockResolvedValue(1);
    (vectorizeProduct as jest.Mock).mockResolvedValue(undefined);
    (prisma.produk.create as jest.Mock).mockResolvedValue({ id_produk: 1 });
  });

  const base = { nama: "Beras", harga: 1000, stok: 5, deskripsi: "d", gambar: "g" };

  async function createdData(extra: Record<string, unknown>) {
    await POST(makeRequest("POST", "http://localhost/api/products", { ...base, ...extra }));
    return (prisma.produk.create as jest.Mock).mock.calls[0][0].data;
  }

  test("TC-17: satuan_produk valid & unit_nama → satuan dibulatkan, unit_nama di-trim", async () => {
    const data = await createdData({ satuan_produk: "2.6", unit_nama: "  kg  " });

    expect(data.satuan_produk).toBe(3);
    expect(data.unit_nama).toBe("kg");
  });

  test.each([[null], [""], ["abc"], [0], [-5]])(
    "TC-18: satuan_produk %p tidak valid → disimpan null",
    async (val) => {
      const data = await createdData({ satuan_produk: val });

      expect(data.satuan_produk).toBeNull();
    }
  );

  test("TC-19: unit_nama kosong / bukan string → tidak ikut disimpan", async () => {
    const d1 = await createdData({ unit_nama: "   " });
    expect(d1).not.toHaveProperty("unit_nama");

    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
    (prisma.produk.create as jest.Mock).mockResolvedValue({ id_produk: 1 });
    const d2 = await createdData({ unit_nama: 123 });
    expect(d2).not.toHaveProperty("unit_nama");
  });

  test("TC-20: kelompok & wilayah valid → dipetakan ke ID; kosong/tidak valid → null", async () => {
    const ok = await createdData({ kelompok: "3", wilayah: 7 });
    expect(ok.kelompok_bahan_pangan).toBe(3);
    expect(ok.id_wilayah).toBe(7);

    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
    (prisma.produk.create as jest.Mock).mockResolvedValue({ id_produk: 1 });
    const bad = await createdData({ kelompok: "", wilayah: "xyz" });
    expect(bad.kelompok_bahan_pangan).toBeNull();
    expect(bad.id_wilayah).toBeNull();

    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
    (prisma.produk.create as jest.Mock).mockResolvedValue({ id_produk: 1 });
    const nul = await createdData({ kelompok: null, wilayah: null });
    expect(nul.kelompok_bahan_pangan).toBeNull();
    expect(nul.id_wilayah).toBeNull();
  });

  test("TC-21: kelompok/wilayah tidak dikirim → field relasi tidak disertakan", async () => {
    const data = await createdData({});

    expect(data).not.toHaveProperty("kelompok_bahan_pangan");
    expect(data).not.toHaveProperty("id_wilayah");
  });
});

