/**
 * UNIT TEST 10 — Reviews (GET & POST /api/reviews)
 * File sumber : app/api/reviews/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock getServerSession dan prisma.
 *               Panggil handler GET dan POST langsung.
 *
 * Jalur kode GET:
 *   [auth]    Tidak login → 401
 *   [happy]   Login → ambil ulasan beserta relasi produk & item_pesanan
 *             Diurutkan tanggal_ulasan desc
 *             Tidak ada ulasan → return data: []
 *   [error]   DB error → 500
 *
 * Jalur kode POST:
 *   [auth]    Tidak login → 401
 *   [input]   id_produk, id_item, atau rating tidak ada → 400
 *   [happy]   Semua field valid → ulasan tersimpan → 200
 *   [logic]   Duplikasi id_item (P2002) → 400 "sudah pernah diulas"
 *   [error]   DB error lainnya → 500
 */

// ─── Mock eksternal dependency ────────────────────────────────────────────────

jest.mock("next-auth/next", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("@/app/api/auth/[...nextauth]/route", () => ({
  authOptions: {},
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    ulasan: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    itemPesanan: {
      findFirst: jest.fn(),
    },
  },
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { GET, POST } from "@/app/api/reviews/route";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";

// ─── Helper ───────────────────────────────────────────────────────────────────

const MOCK_SESSION = { user: { id: "user-uuid-1" } };

function makePostRequest(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const MOCK_REVIEW = {
  id_ulasan: 1,
  id_user: "user-uuid-1",
  id_produk: 10,
  id_item: 5,
  rating: 5,
  komentar: "Bagus!",
  tanggal_ulasan: new Date().toISOString(),
  produk: { nama_produk: "Beras Putih", gambar_url: null },
  item_pesanan: {
    pesanan: {
      id_pesanan: 99,
      order_id: "PANGAN-001",
      tanggal_pesanan: new Date().toISOString(),
    },
  },
};

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 10 — GET & POST /api/reviews
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 10A — GET /api/reviews (History Ulasan)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-1: Tidak login → 401
  test("TC-1: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await GET();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  // TC-2: Login, tidak ada ulasan → return data: []
  test("TC-2: login, belum ada ulasan → return { success: true, data: [] }", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.findMany as jest.Mock).mockResolvedValue([]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
  });

  // TC-3: Login, ada ulasan → return data lengkap dengan relasi
  test("TC-3: login, ada ulasan → return data berisi ulasan dengan relasi produk & item_pesanan", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.findMany as jest.Mock).mockResolvedValue([MOCK_REVIEW]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].produk.nama_produk).toBe("Beras Putih");
  });

  // TC-4: findMany dipanggil dengan where id_user dan orderBy tanggal_ulasan desc
  test("TC-4: findMany dipanggil dengan filter userId + orderBy tanggal_ulasan desc", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.findMany as jest.Mock).mockResolvedValue([]);

    await GET();

    expect(prisma.ulasan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id_user: "user-uuid-1" },
        orderBy: { tanggal_ulasan: "desc" },
      })
    );
  });

  // TC-5: DB error → 500
  test("TC-5: DB error → status 500 dengan pesan kesalahan sistem", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.findMany as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toContain("kesalahan sistem");
  });
});

describe("Unit 10B — POST /api/reviews (Buat Ulasan Baru)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Default: item valid, milik user, pesanan sudah dibayar
    (prisma.itemPesanan.findFirst as jest.Mock).mockResolvedValue({ id_item: 5 });
  });

  // TC-6: Tidak login → 401
  test("TC-6: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await POST(makePostRequest({ id_produk: 10, id_item: 5, rating: 5 }));
    expect(res.status).toBe(401);
  });

  // TC-7: id_produk tidak ada → 400
  test("TC-7: id_produk tidak dikirim → status 400 'id_produk, id_item, and rating are required'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makePostRequest({ id_item: 5, rating: 5 })); // tanpa id_produk
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("id_produk, id_item, and rating are required");
    expect(prisma.ulasan.create).not.toHaveBeenCalled();
  });

  // TC-8: id_item tidak ada → 400
  test("TC-8: id_item tidak dikirim → status 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makePostRequest({ id_produk: 10, rating: 5 })); // tanpa id_item
    expect(res.status).toBe(400);
  });

  // TC-9: rating tidak ada → 400
  test("TC-9: rating tidak dikirim → status 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makePostRequest({ id_produk: 10, id_item: 5 })); // tanpa rating
    expect(res.status).toBe(400);
  });

  // TC-10: Semua field valid → ulasan tersimpan dengan data yang benar
  test("TC-10: semua field valid → prisma.create dipanggil dengan id_user dari session + field yang benar", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.create as jest.Mock).mockResolvedValue(MOCK_REVIEW);

    const res = await POST(makePostRequest({
      id_produk: 10,
      id_item: 5,
      rating: 4,
      komentar: "Produk bagus",
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(prisma.ulasan.create).toHaveBeenCalledWith({
      data: {
        id_user: "user-uuid-1",
        id_produk: 10,
        id_item: 5,
        rating: 4,
        komentar: "Produk bagus",
        is_anonim: false,
      },
    });
  });

  test("TC-10b: is_anonim true dikirim → diteruskan ke prisma.create", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.create as jest.Mock).mockResolvedValue(MOCK_REVIEW);

    await POST(makePostRequest({ id_produk: 10, id_item: 5, rating: 5, is_anonim: true }));

    expect((prisma.ulasan.create as jest.Mock).mock.calls[0][0].data.is_anonim).toBe(true);
  });

  test("TC-10c: rating di luar 1-5 atau bukan bilangan bulat → 400 'Rating harus 1 sampai 5'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    for (const rating of [6, 0.5, "abc"]) {
      const res = await POST(makePostRequest({ id_produk: 10, id_item: 5, rating }));
      const body = await res.json();
      expect(res.status).toBe(400);
      expect(body.error).toBe("Rating harus 1 sampai 5");
    }
    expect(prisma.ulasan.create).not.toHaveBeenCalled();
  });

  test("TC-10d: item bukan milik user / pesanan belum dibayar → 403 'tidak bisa diulas'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.itemPesanan.findFirst as jest.Mock).mockResolvedValue(null);

    const res = await POST(makePostRequest({ id_produk: 10, id_item: 5, rating: 5 }));
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("Item ini tidak bisa diulas");
    expect(prisma.ulasan.create).not.toHaveBeenCalled();
    expect(prisma.itemPesanan.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id_item: 5,
          id_produk: 10,
          pesanan: expect.objectContaining({ id_user: "user-uuid-1" }),
        }),
      })
    );
  });

  // TC-11: komentar tidak dikirim → default ke string kosong ""
  test("TC-11: komentar tidak dikirim → komentar default ke string kosong ''", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.create as jest.Mock).mockResolvedValue(MOCK_REVIEW);

    await POST(makePostRequest({ id_produk: 10, id_item: 5, rating: 3 }));

    const createCall = (prisma.ulasan.create as jest.Mock).mock.calls[0][0];
    expect(createCall.data.komentar).toBe("");
  });

  // TC-12: Error P2002 (unique constraint id_item) → 400 "sudah pernah diulas"
  test("TC-12: error P2002 dari prisma → status 400 'sudah pernah Anda ulas sebelumnya'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    const p2002Error = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    (prisma.ulasan.create as jest.Mock).mockRejectedValue(p2002Error);

    const res = await POST(makePostRequest({ id_produk: 10, id_item: 5, rating: 5 }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toContain("sudah pernah");
  });

  // TC-13: DB error lain (bukan P2002) → 500
  test("TC-13: DB error bukan P2002 → status 500 'kesalahan sistem saat menyimpan ulasan'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.ulasan.create as jest.Mock).mockRejectedValue(new Error("connection refused"));

    const res = await POST(makePostRequest({ id_produk: 10, id_item: 5, rating: 5 }));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toContain("kesalahan sistem");
  });
});