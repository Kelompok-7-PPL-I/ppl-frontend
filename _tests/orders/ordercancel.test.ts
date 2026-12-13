/**
 * UNIT TEST 8 — Cancel Order (PATCH /api/orders/[id]/cancel)
 * File sumber : app/api/orders/[id]/cancel/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock getServerSession, prisma, dan helper Midtrans / order-payment.
 *               Panggil handler PATCH langsung.
 *
 * Jalur kode yang diuji:
 *   [auth]      Tidak login → 401
 *   [validasi]  ID bukan angka → 400; alasan_pembatalan kosong → 400
 *   [ownership] Pesanan tidak ditemukan / bukan milik user → 404
 *   [status]    Sudah dibatalkan → 400; sudah dibayar → 400
 *   [midtrans]  state paid → 409 (+ sinkron jadi dibayar); pending gagal di-expire → 502;
 *               pending sukses di-expire → dibatalkan; order ADMIN- tidak menyentuh Midtrans
 *   [sukses]    prisma.update dipanggil dengan order_status 'dibatalkan' → 200
 *   [DB error]  → 500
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
      update: jest.fn(),
    },
  },
}));

jest.mock("@/lib/midtrans", () => ({
  getMidtransState: jest.fn(),
  expireMidtransTransaction: jest.fn(),
}));

jest.mock("@/lib/order-payment", () => ({
  updateOrderWithStock: jest.fn(),
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { PATCH } from "@/app/api/orders/[id]/cancel/route";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/prisma";
import { getMidtransState, expireMidtransTransaction } from "@/lib/midtrans";
import { updateOrderWithStock } from "@/lib/order-payment";

// ─── Helper ───────────────────────────────────────────────────────────────────

const MOCK_SESSION = { user: { id: "user-uuid-1" } };

function makeRequest(body: unknown = { alasan_pembatalan: "Salah pesan" }): any {
  return new Request("http://localhost/api/orders/1/cancel", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const PENDING_ORDER = {
  id_pesanan: 1,
  id_user: "user-uuid-1",
  order_id: "PANGAN-001",
  status_pembayaran: "pending",
  order_status: null,
};

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 8 — PATCH /api/orders/[id]/cancel
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 8 — PATCH /api/orders/[id]/cancel (Batalkan Pesanan)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue(PENDING_ORDER);
    (prisma.pesanan.update as jest.Mock).mockResolvedValue({});
    (getMidtransState as jest.Mock).mockResolvedValue("pending");
    (expireMidtransTransaction as jest.Mock).mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ── TC-1 ───────────────────────────────────────────────────────────────────
  test("TC-1: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await PATCH(makeRequest(), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe("Unauthorized");
  });

  // ── TC-2 ───────────────────────────────────────────────────────────────────
  test("TC-2: id bukan angka → status 400 'ID pesanan tidak valid.'", async () => {
    const res = await PATCH(makeRequest(), ctx("abc"));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("ID pesanan tidak valid.");
    expect(prisma.pesanan.findFirst).not.toHaveBeenCalled();
  });

  // ── TC-3 ───────────────────────────────────────────────────────────────────
  test("TC-3: alasan_pembatalan kosong → status 400 'Alasan pembatalan wajib diisi.'", async () => {
    const res = await PATCH(makeRequest({}), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Alasan pembatalan wajib diisi.");
    expect(prisma.pesanan.update).not.toHaveBeenCalled();
  });

  // ── TC-4 ───────────────────────────────────────────────────────────────────
  test("TC-4: pesanan tidak ditemukan / bukan milik user → status 404 (query memfilter id_user)", async () => {
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue(null);

    const res = await PATCH(makeRequest(), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Pesanan tidak ditemukan.");
    expect(prisma.pesanan.findFirst).toHaveBeenCalledWith({
      where: { id_pesanan: 1, id_user: "user-uuid-1" },
    });
  });

  // ── TC-5 ───────────────────────────────────────────────────────────────────
  test("TC-5: pesanan sudah dibatalkan → status 400 'Pesanan sudah dibatalkan.'", async () => {
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue({
      ...PENDING_ORDER,
      order_status: "dibatalkan",
    });

    const res = await PATCH(makeRequest(), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Pesanan sudah dibatalkan.");
    expect(prisma.pesanan.update).not.toHaveBeenCalled();
  });

  // ── TC-6 ───────────────────────────────────────────────────────────────────
  test.each(["dibayar", "Dibayar", "settlement", "capture"])(
    "TC-6: status_pembayaran '%s' (sudah dibayar) → status 400 tidak dapat dibatalkan",
    async (status) => {
      (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue({
        ...PENDING_ORDER,
        status_pembayaran: status,
      });

      const res = await PATCH(makeRequest(), ctx("1"));
      const body = await res.json();

      expect(res.status).toBe(400);
      expect(body.error).toBe("Pesanan yang sudah dibayar tidak dapat dibatalkan.");
      expect(prisma.pesanan.update).not.toHaveBeenCalled();
    }
  );

  // ── TC-7 ───────────────────────────────────────────────────────────────────
  test("TC-7: Midtrans state 'paid' → status 409 dan pesanan disinkronkan jadi dibayar/dikemas", async () => {
    (getMidtransState as jest.Mock).mockResolvedValue("paid");

    const res = await PATCH(makeRequest(), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toContain("sudah masuk");
    expect(updateOrderWithStock).toHaveBeenCalledWith(1, {
      status_pembayaran: "dibayar",
      order_status: "dikemas",
    });
    expect(prisma.pesanan.update).not.toHaveBeenCalled();
  });

  // ── TC-8 ───────────────────────────────────────────────────────────────────
  test("TC-8: Midtrans pending tapi gagal di-expire → status 502 dan pesanan tidak dibatalkan", async () => {
    (getMidtransState as jest.Mock).mockResolvedValue("pending");
    (expireMidtransTransaction as jest.Mock).mockResolvedValue(false);

    const res = await PATCH(makeRequest(), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(502);
    expect(body.error).toContain("Gagal menghubungi Midtrans");
    expect(prisma.pesanan.update).not.toHaveBeenCalled();
  });

  // ── TC-9 ───────────────────────────────────────────────────────────────────
  test("TC-9: sukses (Midtrans pending berhasil di-expire) → 200 dan order_status 'dibatalkan' disimpan", async () => {
    const res = await PATCH(makeRequest({ alasan_pembatalan: "Ganti alamat" }), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toBe("Pesanan berhasil dibatalkan.");
    expect(expireMidtransTransaction).toHaveBeenCalledWith("PANGAN-001");
    expect(prisma.pesanan.update).toHaveBeenCalledWith({
      where: { id_pesanan: 1 },
      data: {
        order_status: "dibatalkan",
        alasan_pembatalan: "Ganti alamat",
        tanggal_pembatalan: expect.any(Date),
      },
    });
  });

  // ── TC-10 ──────────────────────────────────────────────────────────────────
  test("TC-10: transaksi Midtrans tidak ada (state bukan paid/pending) → tetap dibatalkan tanpa expire", async () => {
    (getMidtransState as jest.Mock).mockResolvedValue("none");

    const res = await PATCH(makeRequest(), ctx("1"));

    expect(res.status).toBe(200);
    expect(expireMidtransTransaction).not.toHaveBeenCalled();
    expect(prisma.pesanan.update).toHaveBeenCalledTimes(1);
  });

  // ── TC-11 ──────────────────────────────────────────────────────────────────
  test("TC-11: pesanan buatan admin (order_id 'ADMIN-') → Midtrans tidak dihubungi, langsung dibatalkan", async () => {
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue({
      ...PENDING_ORDER,
      order_id: "ADMIN-123",
    });

    const res = await PATCH(makeRequest(), ctx("1"));

    expect(res.status).toBe(200);
    expect(getMidtransState).not.toHaveBeenCalled();
    expect(prisma.pesanan.update).toHaveBeenCalledTimes(1);
  });

  // ── TC-12 ──────────────────────────────────────────────────────────────────
  test("TC-12: DB error saat update → status 500 'Terjadi kesalahan server.'", async () => {
    (prisma.pesanan.update as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await PATCH(makeRequest(), ctx("1"));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Terjadi kesalahan server.");
  });
});


describe("Unit 8 (lanjutan) — cabang tambahan cancel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pesanan.update as jest.Mock).mockResolvedValue({});
    (getMidtransState as jest.Mock).mockResolvedValue("pending");
    (expireMidtransTransaction as jest.Mock).mockResolvedValue(true);
  });

  // TC-13: status_pembayaran null → dianggap belum dibayar, pembatalan dilanjutkan
  test("TC-13: status_pembayaran null → dianggap belum dibayar, pembatalan diproses", async () => {
    (prisma.pesanan.findFirst as jest.Mock).mockResolvedValue({
      ...PENDING_ORDER,
      status_pembayaran: null,
    });

    const res = await PATCH(makeRequest(), ctx("1"));

    expect(res.status).toBe(200);
  });
});
