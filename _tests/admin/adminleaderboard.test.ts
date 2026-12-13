/**
 * UNIT TEST 12 — Admin Leaderboard
 * Mencakup tiga endpoint leaderboard:
 *
 *   Unit 12A — GET /api/admin/leaderboard/pengguna  (top pembeli)
 *   Unit 12B — GET /api/admin/leaderboard/produk    (produk terlaris)
 *   Unit 12C — GET /api/admin/leaderboard/resep     (resep terfavorit)
 *
 * File sumber :
 *   app/api/admin/leaderboard/pengguna/route.ts
 *   app/api/admin/leaderboard/produk/route.ts
 *   app/api/admin/leaderboard/resep/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock prisma. Panggil handler GET langsung.
 *
 * Jalur kode yang diuji (per endpoint):
 *   [empty]   groupBy tidak ada hasil → return array kosong [] langsung (early return)
 *   [happy]   groupBy ada hasil → join dengan detail dari DB → return list terformat
 *   [fallback] detail tidak ditemukan di DB → nama/email fallback ke null atau "—"
 *   [error]   DB error → 500
 */

// ─── Mock eksternal dependency ────────────────────────────────────────────────

jest.mock("@/lib/prisma", () => ({
  prisma: {
    pesanan: { groupBy: jest.fn() },
    pengguna: { findMany: jest.fn() },
    itemPesanan: { groupBy: jest.fn() },
    produk: { findMany: jest.fn() },
    favoritResep: { groupBy: jest.fn() },
    resep: { findMany: jest.fn() },
  },
}));

jest.mock("next-auth", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("@/app/api/auth/[...nextauth]/route", () => ({
  authOptions: {},
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { GET as getPengguna } from "@/app/api/admin/leaderboard/pengguna/route";
import { GET as getProduk } from "@/app/api/admin/leaderboard/produk/route";
import { GET as getResep } from "@/app/api/admin/leaderboard/resep/route";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";

const ADMIN_SESSION = { user: { id: "admin-1", peran: "admin" } };

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 12A — GET /api/admin/leaderboard/pengguna
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 12A — GET /api/admin/leaderboard/pengguna", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
  });

  // TC-1: groupBy tidak ada hasil → return [] langsung (early return, tidak query pengguna)
  test("TC-1: tidak ada pesanan lunas → return array kosong [], pengguna.findMany tidak dipanggil", async () => {
    (prisma.pesanan.groupBy as jest.Mock).mockResolvedValue([]);

    const res = await getPengguna();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual([]);
    expect(prisma.pengguna.findMany).not.toHaveBeenCalled();
  });

  // TC-2: Ada data → return list dengan total_belanja dan total_pesanan
  test("TC-2: ada pesanan lunas → return list terformat dengan total_belanja dan total_pesanan", async () => {
    (prisma.pesanan.groupBy as jest.Mock).mockResolvedValue([
      {
        id_user: "uuid-1",
        _sum: { total_harga: 500000 },
        _count: { id_pesanan: 3 },
      },
    ]);
    (prisma.pengguna.findMany as jest.Mock).mockResolvedValue([
      { id: "uuid-1", nama: "Budi", email: "budi@test.com" },
    ]);

    const res = await getPengguna();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      id: "uuid-1",
      nama: "Budi",
      email: "budi@test.com",
      total_belanja: 500000,
      total_pesanan: 3,
    });
  });

  // TC-3: groupBy filter hanya status "dibayar" atau "Dibayar"
  test("TC-3: groupBy dipanggil dengan filter status_pembayaran in ['dibayar', 'Dibayar']", async () => {
    (prisma.pesanan.groupBy as jest.Mock).mockResolvedValue([]);

    await getPengguna();

    expect(prisma.pesanan.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status_pembayaran: { in: ["dibayar", "Dibayar"] },
        },
      })
    );
  });

  // TC-4: User tidak ditemukan di pengguna.findMany → nama null, email "—"
  test("TC-4: user tidak ditemukan di DB pengguna → nama null, email '—'", async () => {
    (prisma.pesanan.groupBy as jest.Mock).mockResolvedValue([
      {
        id_user: "uuid-ghost",
        _sum: { total_harga: 100000 },
        _count: { id_pesanan: 1 },
      },
    ]);
    (prisma.pengguna.findMany as jest.Mock).mockResolvedValue([]); // user tidak ditemukan

    const res = await getPengguna();
    const body = await res.json();

    expect(body[0].nama).toBeNull();
    expect(body[0].email).toBe("—");
  });

  // TC-5: DB error → 500
  test("TC-5: DB error → status 500", async () => {
    (prisma.pesanan.groupBy as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await getPengguna();
    expect(res.status).toBe(500);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 12B — GET /api/admin/leaderboard/produk
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 12B — GET /api/admin/leaderboard/produk", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
  });

  // TC-6: Tidak ada item pesanan lunas → return [] langsung
  test("TC-6: tidak ada item pesanan lunas → return array kosong [], produk.findMany tidak dipanggil", async () => {
    (prisma.itemPesanan.groupBy as jest.Mock).mockResolvedValue([]);

    const res = await getProduk();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual([]);
    expect(prisma.produk.findMany).not.toHaveBeenCalled();
  });

  // TC-7: Ada data → return list dengan total_terjual dan total_pendapatan
  test("TC-7: ada data → return list terformat dengan total_terjual dan total_pendapatan", async () => {
    (prisma.itemPesanan.groupBy as jest.Mock).mockResolvedValue([
      {
        id_produk: 10,
        _sum: { kuantitas: 100, subtotal: 2500000 },
      },
    ]);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([
      { id_produk: 10, nama_produk: "Beras Putih", gambar_url: null },
    ]);

    const res = await getProduk();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body[0]).toMatchObject({
      id_produk: 10,
      nama_produk: "Beras Putih",
      total_terjual: 100,
      total_pendapatan: 2500000,
    });
  });

  // TC-8: Produk tidak ditemukan di produk.findMany → nama dan gambar fallback "—" dan null
  test("TC-8: produk tidak ditemukan di DB → nama fallback '—', gambar_url null", async () => {
    (prisma.itemPesanan.groupBy as jest.Mock).mockResolvedValue([
      { id_produk: 999, _sum: { kuantitas: 5, subtotal: 50000 } },
    ]);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([]); // tidak ditemukan

    const res = await getProduk();
    const body = await res.json();

    expect(body[0].nama_produk).toBe("—");
    expect(body[0].gambar_url).toBeNull();
  });

  // TC-9: groupBy hanya dari pesanan lunas (filter status_pembayaran)
  test("TC-9: groupBy dipanggil dengan filter pesanan status_pembayaran in STATUS_LUNAS", async () => {
    (prisma.itemPesanan.groupBy as jest.Mock).mockResolvedValue([]);

    await getProduk();

    expect(prisma.itemPesanan.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          pesanan: {
            status_pembayaran: { in: ["dibayar", "Dibayar"] },
          },
        },
      })
    );
  });

  // TC-10: DB error → 500
  test("TC-10: DB error → status 500", async () => {
    (prisma.itemPesanan.groupBy as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await getProduk();
    expect(res.status).toBe(500);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 12C — GET /api/admin/leaderboard/resep
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 12C — GET /api/admin/leaderboard/resep", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
  });

  // TC-11: Tidak ada favorit → return [] langsung
  test("TC-11: tidak ada data favorit resep → return array kosong [], resep.findMany tidak dipanggil", async () => {
    (prisma.favoritResep.groupBy as jest.Mock).mockResolvedValue([]);

    const res = await getResep();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual([]);
    expect(prisma.resep.findMany).not.toHaveBeenCalled();
  });

  // TC-12: Ada data → return list dengan total_favorit dan detail resep
  test("TC-12: ada data → return list terformat dengan judul_resep, kategori_jenis, total_favorit", async () => {
    (prisma.favoritResep.groupBy as jest.Mock).mockResolvedValue([
      { id_resep: 5, _count: { id_fav: 42 } },
    ]);
    (prisma.resep.findMany as jest.Mock).mockResolvedValue([
      {
        id_resep: 5,
        judul_resep: "Nasi Goreng Spesial",
        gambar_url: null,
        kategori_jenis: "Masakan Indonesia",
      },
    ]);

    const res = await getResep();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body[0]).toMatchObject({
      id_resep: 5,
      judul_resep: "Nasi Goreng Spesial",
      kategori_jenis: "Masakan Indonesia",
      total_favorit: 42,
    });
  });

  // TC-13: Resep tidak ditemukan di resep.findMany → judul fallback "Resep #id"
  test("TC-13: resep tidak ditemukan di DB → judul fallback 'Resep #{id}'", async () => {
    (prisma.favoritResep.groupBy as jest.Mock).mockResolvedValue([
      { id_resep: 99, _count: { id_fav: 10 } },
    ]);
    (prisma.resep.findMany as jest.Mock).mockResolvedValue([]); // tidak ditemukan

    const res = await getResep();
    const body = await res.json();

    expect(body[0].judul_resep).toBe("Resep #99");
  });

  // TC-14: DB error → 500
  test("TC-14: DB error → status 500", async () => {
    (prisma.favoritResep.groupBy as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await getResep();
    expect(res.status).toBe(500);
  });
});
describe("Unit 12 — Auth guard leaderboard admin", () => {
  const handlers: [string, () => Promise<Response>][] = [
    ["pengguna", getPengguna],
    ["produk", getProduk],
    ["resep", getResep],
  ];

  test.each(handlers)("%s: tanpa session → 401", async (_n, handler) => {
    (getServerSession as jest.Mock).mockResolvedValue(null);
    const res = await handler();
    expect(res.status).toBe(401);
  });

  test.each(handlers)("%s: bukan admin → 403", async (_n, handler) => {
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: "u1", peran: "customer" } });
    const res = await handler();
    expect(res.status).toBe(403);
  });
});


// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 12 (lanjutan) — cabang fallback nilai null
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 12 (lanjutan) — fallback _sum null", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
  });

  // TC-21: produk: _sum null → total 0
  test("TC-21: leaderboard produk, _sum.kuantitas & _sum.subtotal null → total 0", async () => {
    (prisma.itemPesanan.groupBy as jest.Mock).mockResolvedValue([
      { id_produk: 1, _sum: { kuantitas: null, subtotal: null } },
    ]);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([
      { id_produk: 1, nama_produk: "Beras", gambar_url: "x.jpg" },
    ]);

    const res = await getProduk();
    const body = await res.json();

    expect(body[0]).toEqual({
      id_produk: 1,
      nama_produk: "Beras",
      gambar_url: "x.jpg",
      total_terjual: 0,
      total_pendapatan: 0,
    });
  });

  // TC-22: pengguna: total_harga null → total_belanja 0, user ditemukan → nama & email dari DB
  test("TC-22: leaderboard pengguna, _sum.total_harga null → total_belanja 0; user ditemukan → nama/email dari DB", async () => {
    (prisma.pesanan.groupBy as jest.Mock).mockResolvedValue([
      { id_user: "u1", _sum: { total_harga: null }, _count: { id_pesanan: 2 } },
    ]);
    (prisma.pengguna.findMany as jest.Mock).mockResolvedValue([
      { id: "u1", nama: "Budi", email: "budi@test.com" },
    ]);

    const res = await getPengguna();
    const body = await res.json();

    expect(body[0]).toMatchObject({
      id: "u1",
      nama: "Budi",
      email: "budi@test.com",
      total_belanja: 0,
      total_pesanan: 2,
    });
  });

  // TC-23: resep ditemukan → judul/gambar/kategori dari DB
  test("TC-23: leaderboard resep, resep ditemukan → judul, gambar, kategori dari DB", async () => {
    (prisma.favoritResep.groupBy as jest.Mock).mockResolvedValue([
      { id_resep: 5, _count: { id_fav: 3 } },
    ]);
    (prisma.resep.findMany as jest.Mock).mockResolvedValue([
      { id_resep: 5, judul_resep: "Nasi Goreng", gambar_url: "n.jpg", kategori_jenis: "Utama" },
    ]);

    const res = await getResep();
    const body = await res.json();

    expect(body[0]).toEqual({
      id_resep: 5,
      judul_resep: "Nasi Goreng",
      gambar_url: "n.jpg",
      kategori_jenis: "Utama",
      total_favorit: 3,
    });
  });
});
