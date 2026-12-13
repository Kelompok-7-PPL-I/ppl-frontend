/**
 * UNIT TEST 7 — Orders (GET /api/orders)
 * File sumber : app/api/orders/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock getServerSession dan prisma.
 *               Panggil handler GET langsung dengan berbagai query param.
 *
 * Jalur kode yang diuji:
 *   [auth]    Tidak login → 401
 *   [openOrder] openOrder ada → cari satu pesanan spesifik, return array 1 item
 *   [openOrder] openOrder tidak ditemukan → return orders: []
 *   [tab: Semua Pesanan] → whereClause hanya filter userId
 *   [tab: Belum Bayar]   → filter notIn dibayar/settlement/capture + not dibatalkan
 *   [tab: Dibatalkan]    → filter order_status = dibatalkan
 *   [tab: Dalam Proses]  → filter notIn pending + order_status dikemas
 *   [tab: Dalam Pengiriman] → filter in dibayar/settlement/capture + dikirim
 *   [tab: Selesai]       → filter in dibayar/settlement/capture + selesai
 *   [pagination]         → take 10, skip sesuai page, return totalPages
 *   [DB error]           → 500
 */

// ─── Mock eksternal dependency ────────────────────────────────────────────────

jest.mock("next-auth", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("@/app/api/auth/[...nextauth]/route", () => ({
  authOptions: {},
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    pesanan: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
    },
  },
}));

// Sinkronisasi pembayaran ke Midtrans di-mock supaya tidak memanggil jaringan
jest.mock("@/lib/order-payment", () => ({
  syncPendingPayments: jest.fn().mockResolvedValue(undefined),
  updateOrderWithStock: jest.fn().mockResolvedValue(undefined),
}));

// Verifikasi pembayaran ke Midtrans di-mock (dipakai PATCH /status)
jest.mock("@/lib/midtrans", () => ({
  isMidtransPaid: jest.fn(),
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { GET } from "@/app/api/orders/route";
import { PATCH } from "@/app/api/orders/[id]/status/route";
import { isMidtransPaid } from "@/lib/midtrans";
import { updateOrderWithStock } from "@/lib/order-payment";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/prisma";

// ─── Helper ───────────────────────────────────────────────────────────────────

const MOCK_SESSION = { user: { id: "user-uuid-1" } };

function makeRequest(params: Record<string, string> = {}): Request {
  const url = new URL("http://localhost/api/orders");
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new Request(url.toString(), { method: "GET" });
}

const MOCK_ORDER = {
  id_pesanan: 1,
  order_id: "PANGAN-001",
  total_harga: 50000,
  status_pembayaran: "pending",
  order_status: "dikemas",
  item_pesanan: [],
};

function mockPaginatedResponse(orders = [MOCK_ORDER], count = 1) {
  (prisma.pesanan.findMany as jest.Mock).mockResolvedValue(orders);
  (prisma.pesanan.count as jest.Mock).mockResolvedValue(count);
}

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 7 — GET /api/orders
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 7 — GET /api/orders (Daftar Pesanan User)", () => { 
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ── TC-1: Tidak login → 401 ────────────────────────────────────────────────
  test("TC-1: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain("login");
  });

  // ── TC-2: openOrder ada, pesanan ditemukan → return array 1 pesanan ────────
  test("TC-2: query openOrder ada, pesanan ditemukan → return orders berisi 1 pesanan", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue(MOCK_ORDER);

    const res = await GET(makeRequest({ openOrder: "PANGAN-001" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.orders).toHaveLength(1);
    expect(body.orders[0].order_id).toBe("PANGAN-001");
    // findMany tidak boleh dipanggil saat openOrder mode
    expect(prisma.pesanan.findMany).not.toHaveBeenCalled();
  });

  // ── TC-3: openOrder ada, pesanan tidak ditemukan → return orders: [] ───────
  test("TC-3: query openOrder ada, pesanan tidak ditemukan → return orders: []", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue(null);

    const res = await GET(makeRequest({ openOrder: "PANGAN-NOTFOUND" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.orders).toEqual([]);
  });

  // ── TC-4: Tab "Semua Pesanan" (default) → whereClause hanya userId ─────────
  test("TC-4: tab 'Semua Pesanan' (default) → findMany dipanggil hanya dengan filter userId", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    mockPaginatedResponse();

    await GET(makeRequest()); // tanpa tab param → default "Semua Pesanan"

    expect(prisma.pesanan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id_user: "user-uuid-1" },
      })
    );
  });

  // ── TC-5: Tab "Belum Bayar" → filter notIn + not dibatalkan ───────────────
  test("TC-5: tab 'Belum Bayar' → where berisi status_pembayaran notIn dan order_status not dibatalkan", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    mockPaginatedResponse();

    await GET(makeRequest({ tab: "Belum Bayar" }));

    expect(prisma.pesanan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status_pembayaran: { notIn: ["dibayar", "Dibayar", "settlement", "capture", "gagal", "Gagal"] },
          OR: [{ order_status: null }, { order_status: { not: "dibatalkan" } }],
        }),
      })
    );
  });

  // ── TC-6: Tab "Dibatalkan" → filter order_status = dibatalkan ─────────────
  test("TC-6: tab 'Dibatalkan' → where berisi OR order_status dibatalkan / pembayaran gagal", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    mockPaginatedResponse();

    await GET(makeRequest({ tab: "Dibatalkan" }));

    expect(prisma.pesanan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ order_status: "dibatalkan" }, { status_pembayaran: { in: ["gagal", "Gagal"] } }],
        }),
      })
    );
  });

  // ── TC-7: Tab "Dalam Proses" → filter notIn pending + order_status dikemas ─
  test("TC-7: tab 'Dalam Proses' → filter status_pembayaran in (sudah dibayar) + order_status dikemas", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    mockPaginatedResponse();

    await GET(makeRequest({ tab: "Dalam Proses" }));

    expect(prisma.pesanan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status_pembayaran: { in: ["dibayar", "Dibayar", "settlement", "capture"] },
          order_status: "dikemas",
        }),
      })
    );
  });

  // ── TC-8: Tab "Dalam Pengiriman" → filter in + dikirim ────────────────────
  test("TC-8: tab 'Dalam Pengiriman' → filter status_pembayaran in + order_status dikirim", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    mockPaginatedResponse();

    await GET(makeRequest({ tab: "Dalam Pengiriman" }));

    expect(prisma.pesanan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status_pembayaran: { in: ["dibayar", "Dibayar", "settlement", "capture"] },
          order_status: "dikirim",
        }),
      })
    );
  });

  // ── TC-9: Tab "Selesai" → filter in + selesai ─────────────────────────────
  test("TC-9: tab 'Selesai' → filter status_pembayaran in + order_status selesai", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    mockPaginatedResponse();

    await GET(makeRequest({ tab: "Selesai" }));

    expect(prisma.pesanan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status_pembayaran: { in: ["dibayar", "Dibayar", "settlement", "capture"] },
          order_status: "selesai",
        }),
      })
    );
  });

  // ── TC-10: Pagination → take 10, skip sesuai page, totalPages dihitung ─────
  test("TC-10: page=2 → skip=10, take=10, totalPages dihitung dari count÷10", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    mockPaginatedResponse([MOCK_ORDER], 25); // 25 total → 3 halaman

    const res = await GET(makeRequest({ page: "2" }));
    const body = await res.json();

    expect(prisma.pesanan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10, skip: 10 })
    );
    expect(body.totalPages).toBe(3);
    expect(body.currentPage).toBe(2);
  });

  // ── TC-11: DB error → 500 dengan orders: [] ───────────────────────────────
  test("TC-11: DB error → status 500 dan body { orders: [] }", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pesanan.findMany as jest.Mock).mockRejectedValue(new Error("DB down"));
    (prisma.pesanan.count as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.orders).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });
});

describe("Unit 7 (lanjutan) — openOrder numerik", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  // TC-12: openOrder berupa angka → pencarian juga mencocokkan id_pesanan
  test("TC-12: openOrder numerik → where.OR memuat order_id dan id_pesanan", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue(MOCK_ORDER);

    const res = await GET(makeRequest({ openOrder: "1" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.orders).toHaveLength(1);
    expect(prisma.pesanan.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id_user: "user-uuid-1",
          OR: [{ order_id: "1" }, { id_pesanan: 1 }],
        },
      })
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 7B — PATCH /api/orders/[id]/status
//  File sumber : app/api/orders/[id]/status/route.ts
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 7B — PATCH /api/orders/[id]/status (Ubah Status Pesanan)", () => {
  const USER = { user: { id: "user-uuid-1", peran: "customer" } };
  const ADMIN = { user: { id: "admin-uuid", peran: "admin" } };

  const makePatch = (body: unknown) =>
    new Request("http://localhost/api/orders/1/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const params = (id = "1") => ({ params: Promise.resolve({ id }) });
  const order = (over: Record<string, unknown> = {}) => ({
    id_user: "user-uuid-1",
    order_id: "ORD-1",
    status_pembayaran: "pending",
    order_status: "dikemas",
    ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    (prisma.pesanan.findUnique as jest.Mock).mockResolvedValue(order());
    (updateOrderWithStock as jest.Mock).mockResolvedValue(undefined);
  });

  test("TC-13: tidak login → 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);
    const res = await PATCH(makePatch({ status: "dibayar" }), params());
    expect(res.status).toBe(401);
  });

  test("TC-14: id bukan angka → 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    const res = await PATCH(makePatch({ status: "dibayar" }), params("abc"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("ID pesanan tidak valid");
  });

  test("TC-15: pesanan tidak ditemukan → 404", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (prisma.pesanan.findUnique as jest.Mock).mockResolvedValue(null);
    const res = await PATCH(makePatch({ status: "dibayar" }), params());
    expect(res.status).toBe(404);
  });

  test("TC-16: pesanan milik user lain (bukan admin) → 403 Forbidden", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (prisma.pesanan.findUnique as jest.Mock).mockResolvedValue(order({ id_user: "orang-lain" }));
    const res = await PATCH(makePatch({ status: "dibayar" }), params());
    expect(res.status).toBe(403);
    expect(updateOrderWithStock).not.toHaveBeenCalled();
  });

  test("TC-17: body bukan JSON valid → tidak ada data untuk diupdate → 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    const res = await PATCH(makePatch("bukan-json{"), params());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Tidak ada data untuk diupdate");
  });

  test("TC-18: body kosong {} → 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    const res = await PATCH(makePatch({}), params());
    expect(res.status).toBe(400);
  });

  test("TC-19: user mengubah status pembayaran selain 'dibayar' → 403", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    const res = await PATCH(makePatch({ status: "gagal" }), params());
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Status pembayaran tidak bisa diubah");
  });

  test("TC-20: user 'dibayar' tapi Midtrans gagal diverifikasi (null) → 502", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (isMidtransPaid as jest.Mock).mockResolvedValue(null);
    const res = await PATCH(makePatch({ status: "dibayar" }), params());
    expect(res.status).toBe(502);
    expect(updateOrderWithStock).not.toHaveBeenCalled();
  });

  test("TC-21: user 'dibayar' tapi Midtrans belum lunas → 409", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (isMidtransPaid as jest.Mock).mockResolvedValue(false);
    const res = await PATCH(makePatch({ status: "dibayar" }), params());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Pembayaran belum terkonfirmasi");
  });

  test("TC-22: user 'dibayar' dan Midtrans lunas → update status_pembayaran + order_status 'dikemas'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (isMidtransPaid as jest.Mock).mockResolvedValue(true);
    const res = await PATCH(makePatch({ status: "dibayar" }), params());
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(isMidtransPaid).toHaveBeenCalledWith("ORD-1");
    expect(updateOrderWithStock).toHaveBeenCalledWith(1, {
      status_pembayaran: "dibayar",
      order_status: "dikemas",
    });
  });

  test("TC-23: pesanan sudah lunas → Midtrans tidak dicek lagi, order_status tidak di-reset ke 'dikemas'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (prisma.pesanan.findUnique as jest.Mock).mockResolvedValue(
      order({ status_pembayaran: "dibayar", order_status: "dikirim" })
    );
    const res = await PATCH(makePatch({ status: "dibayar" }), params());
    expect(res.status).toBe(200);
    expect(isMidtransPaid).not.toHaveBeenCalled();
    expect(updateOrderWithStock).toHaveBeenCalledWith(1, { status_pembayaran: "dibayar" });
  });

  test("TC-24: user mengubah order_status selain 'selesai' → 403", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    const res = await PATCH(makePatch({ order_status: "dikirim" }), params());
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Status pesanan tidak bisa diubah");
  });

  test("TC-25: user 'selesai' tapi pesanan belum 'dikirim' → 409", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    const res = await PATCH(makePatch({ order_status: "selesai" }), params());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Pesanan belum dalam pengiriman");
  });

  test("TC-26: order_status null di DB → dianggap belum dikirim → 409", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (prisma.pesanan.findUnique as jest.Mock).mockResolvedValue(order({ order_status: null }));
    const res = await PATCH(makePatch({ order_status: "selesai" }), params());
    expect(res.status).toBe(409);
  });

  test("TC-27: user 'selesai' saat pesanan 'dikirim' (case-insensitive) → 200", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(USER);
    (prisma.pesanan.findUnique as jest.Mock).mockResolvedValue(order({ order_status: "Dikirim" }));
    const res = await PATCH(makePatch({ order_status: "selesai" }), params());
    expect(res.status).toBe(200);
    expect(updateOrderWithStock).toHaveBeenCalledWith(1, { order_status: "selesai" });
  });

  test("TC-28: admin boleh mengubah pesanan milik siapa saja ke status apa pun tanpa cek Midtrans", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN);
    (prisma.pesanan.findUnique as jest.Mock).mockResolvedValue(order({ id_user: "orang-lain" }));
    const res = await PATCH(makePatch({ status: "dibayar", order_status: "dikirim" }), params());
    expect(res.status).toBe(200);
    expect(isMidtransPaid).not.toHaveBeenCalled();
    expect(updateOrderWithStock).toHaveBeenCalledWith(1, {
      status_pembayaran: "dibayar",
      order_status: "dikirim",
    });
  });

  test("TC-29: admin set status pembayaran non-lunas → tidak menyentuh order_status", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN);
    const res = await PATCH(makePatch({ status: "gagal" }), params());
    expect(res.status).toBe(200);
    expect(updateOrderWithStock).toHaveBeenCalledWith(1, { status_pembayaran: "gagal" });
  });

  test("TC-30: updateOrderWithStock melempar error → 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(ADMIN);
    (updateOrderWithStock as jest.Mock).mockRejectedValue(new Error("DB down"));
    const res = await PATCH(makePatch({ order_status: "dikirim" }), params());
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Terjadi kesalahan server");
  });
});
