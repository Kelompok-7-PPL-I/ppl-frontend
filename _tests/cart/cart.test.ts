/**
 * UNIT TEST 4 — Cart (Keranjang Belanja)
 * Mencakup semua method + bulk endpoint:
 *
 *   Unit 4A — GET    /api/cart              (ambil isi keranjang)
 *   Unit 4B — POST   /api/cart              (tambah item ke keranjang)
 *   Unit 4C — PUT    /api/cart              (update quantity item)
 *   Unit 4D — DELETE /api/cart              (hapus item)
 *   Unit 4E — POST   /api/cart/bulk         (tambah banyak item sekaligus)
 *
 * File sumber :
 *   app/api/cart/route.ts
 *   app/api/cart/bulk/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock getServerSession, prisma. Panggil handler langsung.
 *
 * Jalur kode yang diuji:
 *   [auth]   Tidak login → 401
 *   [GET]    Ambil & format items, fallback image jika gambar_url null
 *   [POST]   Produk sudah ada → increment jumlah; belum ada → create baru
 *   [PUT]    quantity < 1 → 400; valid → update
 *   [DELETE] id tidak ada di query → 400; ada → delete
 *   [BULK]   payload bukan array → 400; item tanpa id_produk/jumlah dilewati;
 *            transaksi sukses → 200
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
    keranjang: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
    produk: {
      findUnique: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  },
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { GET, POST, PUT, DELETE } from "@/app/api/cart/route";
import { POST as BULK } from "@/app/api/cart/bulk/route";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";

// ─── Helper ───────────────────────────────────────────────────────────────────

// Default: tidak ada harga promo, produk punya stok 10
beforeEach(() => {
  (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);
  (prisma.produk.findUnique as jest.Mock).mockResolvedValue({ stok: 10 });
});

const MOCK_SESSION = { user: { id: "user-uuid-1", email: "user@test.com" } };

function makeRequest(method: string, url: string, body?: Record<string, unknown>): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 4A — GET /api/cart
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 4A — GET /api/cart (Ambil Keranjang)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-1: Tidak login → 401
  test("TC-1: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await GET(makeRequest("GET", "http://localhost/api/cart"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  // TC-2: Login, keranjang kosong → return array kosong
  test("TC-2: login, keranjang kosong → return array kosong []", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([]);

    const res = await GET(makeRequest("GET", "http://localhost/api/cart"));
    const body = await res.json();

    expect(res.status).toBe(999);
    expect(body).toEqual([]);
  });

  // TC-3: Login, ada item → diformat dengan benar (price jadi Number, checked: true)
  test("TC-3: login, ada item → response diformat: price Number, checked true, image fallback", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([
      {
        id_keranjang: 1,
        id_produk: 10,
        jumlah: 2,
        produk: {
          nama_produk: "Beras Putih",
          harga: "25000",       // dari DB bisa string/Decimal
          stok: 10,
          gambar_url: null,     // null → harus pakai fallback URL
        },
      },
    ]);

    const res = await GET(makeRequest("GET", "http://localhost/api/cart"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      id_keranjang: 1,
      id_produk: 10,
      name: "Beras Putih",
      price: 25000,
      originalPrice: null,
      quantity: 2,
      checked: true,
      image: expect.stringContaining("unsplash"), // fallback URL
    });
  });

  // TC-4: Login, gambar_url ada → pakai URL asli (bukan fallback)
  test("TC-4: gambar_url tersedia → image memakai URL dari DB, bukan fallback", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([
      {
        id_keranjang: 2,
        id_produk: 11,
        jumlah: 1,
        produk: {
          nama_produk: "Jagung",
          harga: "10000",
          stok: 5,
          gambar_url: "https://storage.example.com/jagung.jpg",
        },
      },
    ]);

    const res = await GET(makeRequest("GET", "http://localhost/api/cart"));
    const body = await res.json();

    expect(body[0].image).toBe("https://storage.example.com/jagung.jpg");
  });

  // TC-5: DB error → 500
  test("TC-5: DB error → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await GET(makeRequest("GET", "http://localhost/api/cart"));
    expect(res.status).toBe(500);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 4B — POST /api/cart
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 4B — POST /api/cart (Tambah Item)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-6: Tidak login → 401
  test("TC-6: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 10, quantity: 1,
    }));
    expect(res.status).toBe(401);
  });

  // TC-7: Produk belum ada di keranjang → prisma.create dipanggil
  test("TC-7: produk belum di keranjang → item baru dibuat via prisma.create", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.keranjang.create as jest.Mock).mockResolvedValue({
      id_keranjang: 5, id_produk: 10, jumlah: 2,
    });

    const res = await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 10, quantity: 2,
    }));

    expect(res.status).toBe(200);
    expect(prisma.keranjang.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ id_produk: 10, jumlah: 2 }),
      })
    );
    expect(prisma.keranjang.update).not.toHaveBeenCalled();
  });

  // TC-8: Produk sudah ada → jumlah di-increment, bukan create baru
  test("TC-8: produk sudah di keranjang → jumlah di-increment via prisma.update", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockResolvedValue({
      id_keranjang: 5, id_produk: 10, jumlah: 3,
    });
    (prisma.keranjang.update as jest.Mock).mockResolvedValue({
      id_keranjang: 5, jumlah: 5,
    });

    await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 10, quantity: 2,
    }));

    expect(prisma.keranjang.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { jumlah: 5 }, // 3 (lama) + 2 (baru)
      })
    );
    expect(prisma.keranjang.create).not.toHaveBeenCalled();
  });

  // TC-9: quantity default 1 jika tidak dikirim
  test("TC-9: quantity tidak dikirim → default ke 1", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.keranjang.create as jest.Mock).mockResolvedValue({ id_keranjang: 6 });

    await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 11,
      // quantity tidak dikirim
    }));

    expect(prisma.keranjang.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ jumlah: 1 }),
      })
    );
  });

  // TC-9a: quantity tidak valid → 400
  test("TC-9a: quantity < 1 → status 400 'Jumlah tidak valid'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 10, quantity: 0,
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Jumlah tidak valid");
    expect(prisma.keranjang.create).not.toHaveBeenCalled();
  });

  // TC-9b: produk tidak ada → 404
  test("TC-9b: produk tidak ditemukan → status 404", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findUnique as jest.Mock).mockResolvedValue(null);

    const res = await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 999, quantity: 1,
    }));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Produk tidak ditemukan");
  });

  // TC-9c: stok habis → 400
  test("TC-9c: stok produk 0 → status 400 'Stok produk habis'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findUnique as jest.Mock).mockResolvedValue({ stok: 0 });

    const res = await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 10, quantity: 1,
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Stok produk habis");
    expect(prisma.keranjang.create).not.toHaveBeenCalled();
  });

  // TC-9d: jumlah melebihi stok → 400
  test("TC-9d: jumlah di keranjang + request > stok → status 400 'Stok tidak cukup'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findUnique as jest.Mock).mockResolvedValue({ stok: 4 });
    (prisma.keranjang.findFirst as jest.Mock).mockResolvedValue({
      id_keranjang: 5, id_produk: 10, jumlah: 3,
    });

    const res = await POST(makeRequest("POST", "http://localhost/api/cart", {
      id_produk: 10, quantity: 2,
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toContain("Stok tidak cukup");
    expect(prisma.keranjang.update).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 4C — PUT /api/cart
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 4C — PUT /api/cart (Update Quantity)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-10: Tidak login → 401
  test("TC-10: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await PUT(makeRequest("PUT", "http://localhost/api/cart", {
      id_keranjang: 5, quantity: 3,
    }));
    expect(res.status).toBe(401);
  });

  // TC-11: quantity < 1 → 400
  test("TC-11: quantity < 1 → status 400 'Quantity must be at least 1'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await PUT(makeRequest("PUT", "http://localhost/api/cart", {
      id_keranjang: 5, quantity: 0,
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Quantity must be at least 1");
    expect(prisma.keranjang.updateMany).not.toHaveBeenCalled();
  });

  // TC-12: quantity valid → prisma.update dipanggil dengan benar
  test("TC-12: quantity valid → prisma.update dipanggil, return item terupdate", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockResolvedValue({ produk: { stok: 10 } });
    (prisma.keranjang.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

    const res = await PUT(makeRequest("PUT", "http://localhost/api/cart", {
      id_keranjang: 5, quantity: 4,
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(prisma.keranjang.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id_keranjang: 5, id_user: "user-uuid-1" },
        data: { jumlah: 4 },
      })
    );
    expect(body).toEqual({ success: true, id_keranjang: 5, jumlah: 4 });
  });

  // TC-12a: quantity melebihi stok → 400
  test("TC-12a: quantity > stok → status 400 'Stok tidak cukup'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockResolvedValue({ produk: { stok: 3 } });

    const res = await PUT(makeRequest("PUT", "http://localhost/api/cart", {
      id_keranjang: 5, quantity: 4,
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toContain("Stok tidak cukup");
    expect(prisma.keranjang.updateMany).not.toHaveBeenCalled();
  });

  // TC-12b: item bukan milik user / tidak ada → 404
  test("TC-12b: item keranjang tidak ditemukan (count 0) → status 404", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.keranjang.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

    const res = await PUT(makeRequest("PUT", "http://localhost/api/cart", {
      id_keranjang: 77, quantity: 2,
    }));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Item keranjang tidak ditemukan");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 4D — DELETE /api/cart
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 4D — DELETE /api/cart (Hapus Item)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-13: Tidak login → 401
  test("TC-13: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await DELETE(
      makeRequest("DELETE", "http://localhost/api/cart?id=5")
    );
    expect(res.status).toBe(401);
  });

  // TC-14: Query param id tidak ada → 400
  test("TC-14: query param id tidak ada → status 400 'Missing id'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await DELETE(
      makeRequest("DELETE", "http://localhost/api/cart") // tanpa ?id=
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Missing id");
    expect(prisma.keranjang.deleteMany).not.toHaveBeenCalled();
  });

  // TC-15: id valid → prisma.delete dipanggil dan return success
  test("TC-15: id valid → prisma.deleteMany dipanggil, return { success: true }", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });

    const res = await DELETE(
      makeRequest("DELETE", "http://localhost/api/cart?id=5")
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(prisma.keranjang.deleteMany).toHaveBeenCalledWith({
      where: { id_keranjang: 5, id_user: "user-uuid-1" },
    });
    expect(body.success).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 4E — POST /api/cart/bulk
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 4E — POST /api/cart/bulk (Tambah Banyak Item)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-16: Tidak login → 401
  test("TC-16: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await BULK(makeRequest("POST", "http://localhost/api/cart/bulk", {
      items: [{ id_produk: 1, jumlah: 2 }],
    }));
    expect(res.status).toBe(401);
  });

  // TC-17: Payload bukan array → 400
  test("TC-17: items bukan array → status 400 'Invalid payload'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await BULK(makeRequest("POST", "http://localhost/api/cart/bulk", {
      items: "bukan-array",
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Invalid payload");
  });

  // TC-18: Array kosong → transaksi dijalankan, return sukses dengan items kosong
  test("TC-18: items array kosong → transaksi tetap dijalankan, return { success: true, items: [] }", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.$transaction as jest.Mock).mockImplementation(async (fn) => {
      await fn({ keranjang: { findFirst: jest.fn(), create: jest.fn(), update: jest.fn() } });
    });

    const res = await BULK(makeRequest("POST", "http://localhost/api/cart/bulk", {
      items: [],
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.items).toEqual([]);
  });

  // TC-19: Item tanpa id_produk atau jumlah → item tersebut dilewati (skip)
  test("TC-19: item tanpa id_produk atau jumlah → item dilewati, tidak error", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    let capturedTx: any;
    (prisma.$transaction as jest.Mock).mockImplementation(async (fn) => {
      const tx = {
        keranjang: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id_keranjang: 99 }),
          update: jest.fn(),
        },
      };
      capturedTx = tx;
      await fn(tx);
    });

    const res = await BULK(makeRequest("POST", "http://localhost/api/cart/bulk", {
      items: [
        { id_produk: 1, jumlah: 2 },  // valid
        { jumlah: 3 },                 // tidak ada id_produk → skip
        { id_produk: 2 },              // tidak ada jumlah → skip
      ],
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    // Hanya 1 item valid yang diproses
    expect(capturedTx.keranjang.create).toHaveBeenCalledTimes(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 4 (lanjutan) — penanganan error DB (catch) & cabang bulk
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 4F — error handling & cabang tambahan cart", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);
    (prisma.produk.findUnique as jest.Mock).mockResolvedValue({ stok: 10 });
  });

  test("TC-20: POST /api/cart, DB error → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await POST(makeRequest("POST", "http://localhost/api/cart", { id_produk: 10, quantity: 1 }));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("DB down");
  });

  test("TC-21: PUT /api/cart, tidak login → 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await PUT(makeRequest("PUT", "http://localhost/api/cart", { id_keranjang: 1, quantity: 1 }));

    expect(res.status).toBe(401);
  });

  test("TC-22: PUT /api/cart, DB error → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findFirst as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await PUT(makeRequest("PUT", "http://localhost/api/cart", { id_keranjang: 5, quantity: 2 }));

    expect(res.status).toBe(500);
  });

  test("TC-23: DELETE /api/cart, DB error → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.deleteMany as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await DELETE(makeRequest("DELETE", "http://localhost/api/cart?id=5"));

    expect(res.status).toBe(500);
  });

  test("TC-24: GET /api/cart, produk promo → price harga promo, originalPrice harga asli", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([
      {
        id_keranjang: 1, id_produk: 10, jumlah: 1,
        produk: { nama_produk: "Beras", harga: "25000", gambar_url: "x.jpg", stok: 5, satuan_produk: 1, unit_nama: "kg" },
      },
    ]);
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id_produk: 10, harga_promo: "20000" }]);

    const res = await GET(makeRequest("GET", "http://localhost/api/cart"));
    const body = await res.json();

    expect(body[0].price).toBe(20000);
    expect(body[0].originalPrice).toBe(25000);
  });

  test("TC-25: POST /api/cart/bulk, produk sudah ada di keranjang → jumlah ditambah via update", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    let capturedTx: any;
    (prisma.$transaction as jest.Mock).mockImplementation(async (fn) => {
      capturedTx = {
        keranjang: {
          findFirst: jest.fn().mockResolvedValue({ id_keranjang: 7, jumlah: 3 }),
          update: jest.fn().mockResolvedValue({ id_keranjang: 7, jumlah: 5 }),
          create: jest.fn(),
        },
      };
      await fn(capturedTx);
    });

    const res = await BULK(makeRequest("POST", "http://localhost/api/cart/bulk", {
      items: [{ id_produk: 1, jumlah: 2 }],
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(capturedTx.keranjang.update).toHaveBeenCalledWith({
      where: { id_keranjang: 7 },
      data: { jumlah: 5 },
    });
    expect(capturedTx.keranjang.create).not.toHaveBeenCalled();
    expect(body.items).toEqual([{ id_keranjang: 7, jumlah: 5 }]);
  });

  test("TC-26: POST /api/cart/bulk, transaksi gagal → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.$transaction as jest.Mock).mockRejectedValue(new Error("Tx gagal"));

    const res = await BULK(makeRequest("POST", "http://localhost/api/cart/bulk", {
      items: [{ id_produk: 1, jumlah: 2 }],
    }));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Tx gagal");
  });
});
