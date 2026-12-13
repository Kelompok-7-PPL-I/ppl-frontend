/**
 * UNIT TEST 6 — Checkout (POST /api/checkout)
 * File sumber : app/api/checkout/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock getServerSession, prisma, dan midtrans-client.
 *               Panggil handler POST langsung.
 *
 * Checkout mendukung 5 mode:
 *   "cart"             → ambil semua item dari keranjang
 *   "selected_cart"    → ambil item terpilih dari keranjang
 *   "buy_now"          → beli langsung dari halaman produk
 *   "recipe_checkout"  → beli semua bahan resep
 *   "reorder"          → ulangi pesanan lama
 *
 * Jalur kode yang diuji:
 *   [auth]    Tidak login → 401
 *   [cart]    Keranjang kosong → 400
 *   [cart]    Keranjang ada item → kalkulasi total benar, simpan ke DB, return token
 *   [selected_cart] items kosong → 400
 *   [selected_cart] produk tidak ada di keranjang → 400
 *   [buy_now] items kosong → 400
 *   [buy_now] produk tidak ditemukan di DB → 400
 *   [reorder] items kosong → 400
 *   [harga]   Total dihitung dari DB, bukan dari body client (anti-manipulasi)
 *   [midtrans] Midtrans error → 500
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
    keranjang: { findMany: jest.fn() },
    produk: { findMany: jest.fn() },
    pesanan: { update: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(), // dipakai getPromoPrices()
  },
}));

const mockCreateTransaction = jest.fn();
jest.mock("midtrans-client", () => ({
  Snap: jest.fn().mockImplementation(() => ({
    createTransaction: mockCreateTransaction,
  })),
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { POST } from "@/app/api/checkout/route";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";

// ─── Helper ───────────────────────────────────────────────────────────────────

const MOCK_SESSION = { user: { id: "user-uuid-1", email: "user@test.com" } };

function makeRequest(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const MOCK_CART_ITEM = {
  id_produk: 10,
  jumlah: 2,
  produk: { harga: "25000", nama_produk: "Beras Putih" },
};

// Data stok untuk validasi stok (query produk.findMany kedua di route)
const MOCK_STOK = [{ id_produk: 10, nama_produk: "Beras Putih", stok: 100 }];

const MOCK_PRODUCT = {
  id_produk: 10,
  harga: "25000",
  nama_produk: "Beras Putih",
  stok: 100,
};

const MOCK_TRANSACTION = {
  token: "snap-token-abc123",
  redirect_url: "https://app.sandbox.midtrans.com/snap/v2/vtweb/abc123",
};

// Setup transaksi DB mock yang sukses
function mockSuccessfulTransaction() {
  (prisma.$transaction as jest.Mock).mockImplementation(async (fn) => {
    const tx = {
      pesanan: {
        create: jest.fn().mockResolvedValue({ id_pesanan: 99, order_id: "PANGAN-123" }),
      },
      itemPesanan: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    return fn(tx);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 6 — POST /api/checkout
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 6 — POST /api/checkout", () => {
// spyOn untuk membungkam console.error sebelum test berjalan
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    // Default: tidak ada produk promo, stok cukup, update snap_token sukses
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([]);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue(MOCK_STOK);
    (prisma.pesanan.update as jest.Mock).mockResolvedValue({});
  });

  // afterEach untuk mengembalikan console.error asli setelah selesai
  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ── TC-1: Tidak login → 401 ────────────────────────────────────────────────
  test("TC-1: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await POST(makeRequest({ mode: "cart" }));
    expect(res.status).toBe(401);
  });

  // ── TC-2: Mode "cart", keranjang kosong → 400 ─────────────────────────────
  test("TC-2: mode cart, keranjang kosong → status 400 'Keranjang kosong'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([]);

    const res = await POST(makeRequest({ mode: "cart" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Keranjang kosong");
  });

  // ── TC-3: Mode "cart" sukses → total dihitung dari harga DB × quantity ─────
  test("TC-3: mode cart, ada item → total = harga DB × quantity (bukan dari body client)", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    // Kirim totalAmount palsu dari client → harus diabaikan
    const res = await POST(makeRequest({
      mode: "cart",
      shippingCost: 15000,
      // totalAmount dari client TIDAK dipakai kode
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    // total seharusnya: (25000 × 2) + 15000 = 65000
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({
          gross_amount: 65000,
        }),
      })
    );
  });

  // ── TC-4: Mode "cart" sukses → response berisi token dan pesananId ─────────
  test("TC-4: mode cart sukses → response berisi token, redirect_url, dan pesananId", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({ mode: "cart", shippingCost: 15000 }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.token).toBe("snap-token-abc123");
    expect(body.redirect_url).toContain("midtrans");
    expect(body.pesananId).toBe(99);
  });

  // ── TC-5: Mode "selected_cart", items kosong → 400 ────────────────────────
  test("TC-5: mode selected_cart tanpa items → status 400 'Tidak ada produk yang dipilih'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest({ mode: "selected_cart", items: [] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Tidak ada produk yang dipilih");
  });

  // ── TC-6: Mode "selected_cart", produk tidak ada di keranjang → 400 ────────
  test("TC-6: mode selected_cart, produk tidak ada di keranjang user → status 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([]); // tidak ketemu

    const res = await POST(makeRequest({
      mode: "selected_cart",
      items: [{ id_produk: 99, quantity: 1 }],
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk pilihan tidak ditemukan di keranjang");
  });

  // ── TC-7: Mode "buy_now", items kosong → 400 ──────────────────────────────
  test("TC-7: mode buy_now tanpa items → status 400 'Produk tidak ditemukan'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest({ mode: "buy_now", items: [] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk tidak ditemukan");
  });

  // ── TC-8: Mode "buy_now", produk tidak ada di DB → 400 ───────────────────
  test("TC-8: mode buy_now, produk tidak ditemukan di DB → status 400 'Produk tidak ditemukan'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([]);

    const res = await POST(makeRequest({
      mode: "buy_now",
      items: [{ id_produk: 999, quantity: 1 }],
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk tidak ditemukan");
  });

  // ── TC-9: Mode "reorder", items kosong → 400 ──────────────────────────────
  test("TC-9: mode reorder tanpa items → status 400 'Tidak ada produk untuk reorder'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest({ mode: "reorder", items: [] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Tidak ada produk untuk reorder");
  });

  // ── TC-10: Mode "reorder" sukses → harga diambil dari DB, bukan body ───────
  test("TC-10: mode reorder sukses → harga dari DB, quantity dari request", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([MOCK_PRODUCT]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "reorder",
      items: [{ id_produk: 10, quantity: 3 }],
      shippingCost: 12000,
    }));
    const body = await res.json();

    expect(res.status).toBe(200);
    // total: 25000 × 3 + 12000 = 87000
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 87000 }),
      })
    );
  });

  // ── TC-11: Midtrans error → 500 ───────────────────────────────────────────
  test("TC-11: Midtrans createTransaction error → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockRejectedValue(new Error("Midtrans error"));

    const res = await POST(makeRequest({ mode: "cart", shippingCost: 15000 }));
    expect(res.status).toBe(500);
  });

  // ── TC-12: Mode tidak dikenal → di-fallback ke "cart" ────────────────────
  test("TC-12: mode tidak dikenal → di-fallback ke mode 'cart'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([]); // keranjang kosong

    const res = await POST(makeRequest({ mode: "mode_aneh_ini" }));
    const body = await res.json();

    // Karena fallback ke cart dan keranjang kosong → 400
    expect(res.status).toBe(400);
    expect(body.error).toBe("Keranjang kosong");
  });
  // ── TC-13: Ongkir tidak valid → 400 ───────────────────────────────────────
  test("TC-13: shippingCost tidak ada di daftar resmi → status 400 'Pilihan pengiriman tidak valid'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);

    const res = await POST(makeRequest({ mode: "cart", shippingCost: -1000 }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Pilihan pengiriman tidak valid");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // ── TC-14: Stok tidak cukup → 400 ─────────────────────────────────────────
  test("TC-14: quantity melebihi stok → status 400 'Stok tidak cukup' dan pesanan tidak dibuat", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]); // jumlah 2
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([
      { id_produk: 10, nama_produk: "Beras Putih", stok: 1 },
    ]);

    const res = await POST(makeRequest({ mode: "cart", shippingCost: 15000 }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toContain("Stok tidak cukup");
    expect(body.error).toContain("Beras Putih (sisa 1)");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // ── TC-15: Produk sedang promo → pakai harga promo ────────────────────────
  test("TC-15: produk promo → total dihitung dari harga promo", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id_produk: 10, harga_promo: "20000" }]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({ mode: "cart", shippingCost: 15000 }));

    expect(res.status).toBe(200);
    // (20000 × 2) + 15000 = 55000
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 55000 }),
      })
    );
  });

  // ── TC-16..: mode selected_cart ───────────────────────────────────────────
  test("TC-16: selected_cart sukses → item dari keranjang, catatan dari request ikut tersimpan", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "selected_cart",
      shippingCost: 15000,
      items: [{ id_produk: 10, note: "Tolong yang baru" }],
    }));

    expect(res.status).toBe(200);
    expect(prisma.keranjang.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id_user: "user-uuid-1", id_produk: { in: [10] } },
      })
    );
    // (25000 × 2) + 15000
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 65000 }),
      })
    );
  });

  test("TC-17: selected_cart, produk pilihan tidak ada di keranjang → 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([]);

    const res = await POST(makeRequest({ mode: "selected_cart", items: [{ id_produk: 10 }] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk pilihan tidak ditemukan di keranjang");
  });

  test("TC-18: selected_cart, items kosong → 400 'Tidak ada produk yang dipilih'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest({ mode: "selected_cart", items: [] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Tidak ada produk yang dipilih");
  });

  // ── mode buy_now ──────────────────────────────────────────────────────────
  test("TC-19: buy_now sukses → harga dari DB, quantity dari request", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([MOCK_PRODUCT]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "buy_now",
      shippingCost: 12000,
      items: [{ id: 10, quantity: 3, price: 1 }], // price dari client diabaikan
    }));

    expect(res.status).toBe(200);
    // (25000 × 3) + 12000 = 87000
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 87000 }),
      })
    );
  });

  test("TC-20: buy_now, quantity tidak dikirim → default 1; produk tidak ada di request → quantity 1", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    // DB mengembalikan produk yang tidak diminta client → requested undefined → fallback quantity 1
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([{ ...MOCK_PRODUCT, id_produk: 11 }]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "buy_now",
      shippingCost: 15000,
      items: [{ id_produk: 10 }],
    }));

    expect(res.status).toBe(200);
    // (25000 × 1) + 15000 = 40000
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 40000 }),
      })
    );
  });

  test("TC-21: buy_now, items kosong → 400 'Produk tidak ditemukan'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest({ mode: "buy_now", items: [] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk tidak ditemukan");
  });

  test("TC-22: buy_now, produk tidak ditemukan di DB → 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([]);

    const res = await POST(makeRequest({ mode: "buy_now", items: [{ id_produk: 999 }] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk tidak ditemukan");
  });

  // ── mode recipe_checkout ──────────────────────────────────────────────────
  test("TC-23: recipe_checkout sukses → harga dari DB, quantity dari request", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([MOCK_PRODUCT]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "recipe_checkout",
      shippingCost: 15000,
      items: [{ id_produk: 10, jumlah: 2, note: "bahan resep" }],
    }));

    expect(res.status).toBe(200);
    // (25000 × 2) + 15000
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 65000 }),
      })
    );
  });

  test("TC-24: recipe_checkout, produk tidak ada di request → quantity fallback 1", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([{ ...MOCK_PRODUCT, id_produk: 11 }]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "recipe_checkout",
      shippingCost: 15000,
      items: [{ id_produk: 10 }],
    }));

    expect(res.status).toBe(200);
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 40000 }),
      })
    );
  });

  test("TC-25: recipe_checkout, items kosong → 400 'Tidak ada produk untuk dibeli'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest({ mode: "recipe_checkout", items: [] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Tidak ada produk untuk dibeli");
  });

  test("TC-26: recipe_checkout, produk tidak ditemukan di DB → 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([]);

    const res = await POST(makeRequest({ mode: "recipe_checkout", items: [{ id_produk: 999 }] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk tidak ditemukan");
  });

  // ── mode reorder ──────────────────────────────────────────────────────────
  test("TC-27: reorder, produk tidak ditemukan di DB → 400 'Produk reorder tidak ditemukan'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([]);

    const res = await POST(makeRequest({ mode: "reorder", items: [{ id_produk: 999, quantity: 1 }] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Produk reorder tidak ditemukan");
  });

  test("TC-28: reorder, produk tidak ada di request → quantity fallback 1", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([{ ...MOCK_PRODUCT, id_produk: 11 }]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "reorder",
      shippingCost: 15000,
      items: [{ id_produk: 10, quantity: 5 }],
    }));

    expect(res.status).toBe(200);
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 40000 }),
      })
    );
  });

  // ── item tidak valid disaring → tidak ada item untuk checkout ─────────────
  test("TC-29: item dengan id tidak valid disaring; hasil kosong → items kosong → 400", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);

    const res = await POST(makeRequest({
      mode: "reorder",
      items: [{ id_produk: "abc" }, { id_produk: -1 }, { id_produk: 0 }],
    }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Tidak ada produk untuk reorder");
  });

  test("TC-30: quantity tidak valid (desimal / negatif) → dinormalisasi ke 1", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([MOCK_PRODUCT]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "buy_now",
      shippingCost: 15000,
      items: [{ id_produk: 10, quantity: -4 }],
    }));

    expect(res.status).toBe(200);
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transaction_details: expect.objectContaining({ gross_amount: 40000 }),
      })
    );
  });

  // ── stok habis (stok <= 0) ────────────────────────────────────────────────
  test("TC-31: stok produk 0 → pesan error memuat '(habis)'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    (prisma.produk.findMany as jest.Mock).mockResolvedValue([
      { id_produk: 10, nama_produk: "Beras Putih", stok: 0 },
    ]);

    const res = await POST(makeRequest({ mode: "cart", shippingCost: 15000 }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toContain("Beras Putih (habis)");
    expect(body.outOfStock).toHaveLength(1);
  });

  // ── detail pelanggan & catatan di mode cart ───────────────────────────────
  test("TC-32: userDetails valid → dipakai di customer_details; origin header dipakai di callback", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const req = new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://panganesia.test" },
      body: JSON.stringify({
        mode: "cart",
        shippingCost: 15000,
        items: [{ id_produk: 10, note: "catatan" }],
        userDetails: { nama: "Budi", email: "budi@test.com", nomor_telp: "08111222333" },
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        customer_details: { first_name: "Budi", email: "budi@test.com", phone: "08111222333" },
        callbacks: { finish: "https://panganesia.test/DashboardProduct" },
      })
    );
  });

  test("TC-33: nama placeholder 'Memuat nama...' & telp 'Nomor belum diatur' → pakai nilai default", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockResolvedValue(MOCK_TRANSACTION);

    const res = await POST(makeRequest({
      mode: "cart",
      shippingCost: 15000,
      userDetails: { nama: "Memuat nama...", nomor_telp: "Nomor belum diatur" },
    }));

    expect(res.status).toBe(200);
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        customer_details: {
          first_name: "Customer",
          email: "customer@example.com",
          phone: "081234567890",
        },
      })
    );
  });

  test("TC-34: Midtrans gagal membuat transaksi → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.keranjang.findMany as jest.Mock).mockResolvedValue([MOCK_CART_ITEM]);
    mockSuccessfulTransaction();
    mockCreateTransaction.mockRejectedValue(new Error("Midtrans down"));

    const res = await POST(makeRequest({ mode: "cart", shippingCost: 15000 }));

    expect(res.status).toBe(500);
  });
});
