/**
 * UNIT TEST 11 — Admin Dashboard (GET /api/admin/dashboard)
 * File sumber : app/api/admin/dashboard/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock prisma. Panggil handler GET langsung.
 *               Route dijaga requireAdmin (401 tanpa session, 403 bukan admin); session di-mock.
 *
 * Jalur kode yang diuji:
 *   [stats]     totalPendapatan hanya menjumlahkan pesanan berstatus "dibayar"
 *               pesanan status lain (pending, gagal) tidak dihitung
 *   [stats]     totalPesanan = semua pesanan (tanpa filter status)
 *   [trend]     Pesanan di-group by bulan, diurutkan ascending, ambil 7 terakhir
 *   [status]    Distribusi status: lunas/pending/gagal/lainnya dinormalisasi
 *   [leaderboard] Produk terlaris digabung dengan detail nama & gambar dari DB
 *               Produk tidak ditemukan di produkDetail → nama fallback "#id"
 *   [empty]     Tidak ada data sama sekali → return stats 0, array kosong
 *   [error]     DB error → 500
 */

// ─── Mock eksternal dependency ────────────────────────────────────────────────

jest.mock("@/lib/prisma", () => ({
  prisma: {
    produk: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    pengguna: {
      count: jest.fn(),
    },
    pesanan: {
      findMany: jest.fn(),
    },
    itemPesanan: {
      groupBy: jest.fn(),
    },
  },
}));

jest.mock("next-auth", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("@/app/api/auth/[...nextauth]/route", () => ({
  authOptions: {},
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { GET } from "@/app/api/admin/dashboard/route";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";

const ADMIN_SESSION = { user: { id: "admin-1", peran: "admin" } };

// ─── Helper: setup mock dengan data default ───────────────────────────────────

function setupDefaultMocks({
  totalProduk = 10,
  totalPelanggan = 5,
  pesanan = [],
  produkTerlaris = [],
  produkDetail = [],
}: {
  totalProduk?: number;
  totalPelanggan?: number;
  pesanan?: any[];
  produkTerlaris?: any[];
  produkDetail?: any[];
} = {}) {
  (prisma.produk.count as jest.Mock).mockResolvedValue(totalProduk);
  (prisma.pengguna.count as jest.Mock).mockResolvedValue(totalPelanggan);
  (prisma.pesanan.findMany as jest.Mock).mockResolvedValue(pesanan);
  (prisma.itemPesanan.groupBy as jest.Mock).mockResolvedValue(produkTerlaris);
  (prisma.produk.findMany as jest.Mock).mockResolvedValue(produkDetail);
}

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 11 — GET /api/admin/dashboard
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 11 — GET /api/admin/dashboard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
  });

  // TC-1: Tidak ada data sama sekali → stats semua 0, array kosong
  test("TC-1: tidak ada data → stats semua 0, salesTrend/statusDistribusi/leaderboard kosong", async () => {
    setupDefaultMocks();

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.stats.totalPendapatan).toBe(0);
    expect(body.stats.totalPesanan).toBe(0);
    expect(body.stats.totalProduk).toBe(10);
    expect(body.stats.totalPelanggan).toBe(5);
    expect(body.salesTrend).toEqual([]);
    expect(body.statusDistribusi).toEqual([]);
    expect(body.leaderboard).toEqual([]);
  });

  // TC-2: totalPendapatan hanya menjumlah pesanan berstatus "dibayar"
  test("TC-2: totalPendapatan hanya menjumlah pesanan status 'dibayar', bukan pending/lain", async () => {
    setupDefaultMocks({
      pesanan: [
        { tanggal_pesanan: new Date(), total_harga: 100000, status_pembayaran: "dibayar" },
        { tanggal_pesanan: new Date(), total_harga: 50000, status_pembayaran: "pending" },   // tidak dihitung
        { tanggal_pesanan: new Date(), total_harga: 75000, status_pembayaran: "cancelled" }, // tidak dihitung
      ],
    });

    const res = await GET();
    const body = await res.json();

    expect(body.stats.totalPendapatan).toBe(100000); // hanya pesanan "dibayar"
  });

  // TC-3: totalPesanan menghitung semua pesanan (tanpa filter status)
  test("TC-3: totalPesanan menghitung semua pesanan tanpa filter status", async () => {
    setupDefaultMocks({
      pesanan: [
        { tanggal_pesanan: new Date(), total_harga: 100000, status_pembayaran: "dibayar" },
        { tanggal_pesanan: new Date(), total_harga: 50000, status_pembayaran: "pending" },
        { tanggal_pesanan: new Date(), total_harga: 0, status_pembayaran: "cancelled" },
      ],
    });

    const res = await GET();
    const body = await res.json();

    expect(body.stats.totalPesanan).toBe(3);
  });

  // TC-4: Distribusi status dinormalisasi dengan benar
  test("TC-4: statusDistribusi: dibayar→Lunas, pending→Pending, deny→Gagal, unknown→Lainnya", async () => {
    setupDefaultMocks({
      pesanan: [
        { tanggal_pesanan: new Date(), total_harga: 50000, status_pembayaran: "dibayar" },
        { tanggal_pesanan: new Date(), total_harga: 30000, status_pembayaran: "pending" },
        { tanggal_pesanan: new Date(), total_harga: 0,     status_pembayaran: "deny" },
        { tanggal_pesanan: new Date(), total_harga: 0,     status_pembayaran: "xyz_unknown" },
      ],
    });

    const res = await GET();
    const body = await res.json();

    const statusNames = body.statusDistribusi.map((s: any) => s.name);
    expect(statusNames).toContain("Lunas");
    expect(statusNames).toContain("Pending");
    expect(statusNames).toContain("Gagal");
    expect(statusNames).toContain("Lainnya");
  });

  // TC-5: salesTrend di-group by bulan, ambil 7 terakhir
  test("TC-5: salesTrend → group by bulan, maksimal 7 entri terakhir", async () => {
    // Buat 10 bulan berbeda untuk memastikan hanya 7 terakhir yang diambil
    const pesanan = Array.from({ length: 10 }, (_, i) => ({
      tanggal_pesanan: new Date(2024, i, 1),
      total_harga: 10000,
      status_pembayaran: "dibayar",
    }));
    setupDefaultMocks({ pesanan });

    const res = await GET();
    const body = await res.json();

    expect(body.salesTrend.length).toBeLessThanOrEqual(7);
  });

  // TC-6: Leaderboard gabungkan groupBy dengan detail produk dari DB
  test("TC-6: leaderboard menggabungkan groupBy itemPesanan dengan detail produk dari DB", async () => {
    setupDefaultMocks({
      produkTerlaris: [
        { id_produk: 1, _sum: { kuantitas: 50, subtotal: 1250000 } },
      ],
      produkDetail: [
        { id_produk: 1, nama_produk: "Beras Putih", gambar_url: "https://img.com/beras.jpg" },
      ],
    });

    const res = await GET();
    const body = await res.json();

    expect(body.leaderboard).toHaveLength(1);
    expect(body.leaderboard[0]).toMatchObject({
      id_produk: 1,
      nama_produk: "Beras Putih",
      terjual: 50,
      pendapatan: 1250000,
    });
  });

  // TC-7: Produk tidak ada di produkDetail → nama fallback "Produk #id"
  test("TC-7: produk tidak ditemukan di produkDetail → nama fallback 'Produk #{id}'", async () => {
    setupDefaultMocks({
      produkTerlaris: [
        { id_produk: 99, _sum: { kuantitas: 5, subtotal: 50000 } },
      ],
      produkDetail: [], // kosong → produk 99 tidak ada
    });

    const res = await GET();
    const body = await res.json();

    expect(body.leaderboard[0].nama_produk).toBe("Produk #99");
  });

  // TC-8: DB error → 500
  test("TC-8: DB error pada salah satu query → status 500", async () => {
    (prisma.produk.count as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toContain("Gagal memuat data dashboard");
  });
});
describe("Unit 11 — Auth guard GET /api/admin/dashboard", () => {
  test("tanpa session → 401, DB tidak dipanggil", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(prisma.produk.count).not.toHaveBeenCalled();
  });

  test("login sebagai customer → 403, DB tidak dipanggil", async () => {
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: "u1", peran: "customer" } });
    const res = await GET();
    expect(res.status).toBe(403);
    expect(prisma.produk.count).not.toHaveBeenCalled();
  });
});


// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 11 (lanjutan) — cabang fallback null / nilai kosong
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 11 (lanjutan) — fallback nilai null di dashboard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN_SESSION);
  });

  // TC-9: status_pembayaran & total_harga null → dihitung sebagai 'Lainnya', nominal 0
  test("TC-9: pesanan dengan status_pembayaran null & total_harga null → 'Lainnya', pendapatan 0", async () => {
    setupDefaultMocks({
      pesanan: [
        { tanggal_pesanan: new Date(2026, 4, 10), total_harga: null, status_pembayaran: null },
      ],
    });

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.stats.totalPendapatan).toBe(0);
    expect(body.stats.totalPesanan).toBe(1);
    expect(body.statusDistribusi).toEqual([{ name: "Lainnya", value: 1 }]);
    expect(body.salesTrend).toEqual([{ month: "Mei", penjualan: 0, pesanan: 1 }]);
  });

  // TC-10: pesanan lunas dengan total_harga null → penjualan 0 tapi tetap terhitung lunas
  test("TC-10: pesanan 'dibayar' dengan total_harga null → penjualan 0, status 'Lunas'", async () => {
    setupDefaultMocks({
      pesanan: [
        { tanggal_pesanan: new Date(2026, 4, 10), total_harga: null, status_pembayaran: "dibayar" },
      ],
    });

    const res = await GET();
    const body = await res.json();

    expect(body.stats.totalPendapatan).toBe(0);
    expect(body.salesTrend[0]).toEqual({ month: "Mei", penjualan: 0, pesanan: 1 });
    expect(body.statusDistribusi).toEqual([{ name: "Lunas", value: 1 }]);
  });

  // TC-11: beberapa pesanan di bulan yang sama → digabung ke satu entri trend
  test("TC-11: dua pesanan di bulan yang sama → satu entri trend, pesanan = 2", async () => {
    setupDefaultMocks({
      pesanan: [
        { tanggal_pesanan: new Date(2026, 4, 1), total_harga: 1000, status_pembayaran: "dibayar" },
        { tanggal_pesanan: new Date(2026, 4, 20), total_harga: 2000, status_pembayaran: "dibayar" },
      ],
    });

    const res = await GET();
    const body = await res.json();

    expect(body.salesTrend).toEqual([{ month: "Mei", penjualan: 3000, pesanan: 2 }]);
  });

  // TC-12: _sum null di leaderboard → terjual 0, pendapatan 0
  test("TC-12: _sum.kuantitas & _sum.subtotal null → terjual 0, pendapatan 0", async () => {
    setupDefaultMocks({
      produkTerlaris: [{ id_produk: 1, _sum: { kuantitas: null, subtotal: null } }],
      produkDetail: [{ id_produk: 1, nama_produk: "Beras", gambar_url: null }],
    });

    const res = await GET();
    const body = await res.json();

    expect(body.leaderboard).toEqual([
      { id_produk: 1, nama_produk: "Beras", gambar_url: null, terjual: 0, pendapatan: 0 },
    ]);
  });
});
