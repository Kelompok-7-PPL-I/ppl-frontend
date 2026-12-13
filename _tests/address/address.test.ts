/**
 * UNIT TEST 5 — Edit Profil & Tambah Alamat
 * Mencakup dua route yang satu alur (profile + address):
 *
 *   Unit 5A — GET  /api/profile      (ambil data profil)
 *   Unit 5B — GET  /api/addresses    (ambil daftar alamat)
 *   Unit 5C — POST /api/addresses    (tambah alamat baru)
 *
 * File sumber :
 *   app/api/profile/route.ts
 *   app/api/addresses/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock getServerSession dan prisma.
 *               Panggil handler langsung tanpa HTTP server.
 *
 * Jalur kode yang diuji:
 *   [auth]    Tidak login → 401 (semua endpoint)
 *   [GET /profile]  User ditemukan → 200 dengan data terpilih
 *                   User tidak ditemukan → 404
 *                   DB error → 500
 *   [GET /addresses] Ambil semua alamat milik user, diurutkan is_utama desc
 *                    Alamat kosong → array kosong
 *                    DB error → 500
 *   [POST /addresses] Semua field terisi → alamat tersimpan dengan is_utama: true
 *                     DB error → 500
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
    pengguna: {
      findUnique: jest.fn(),
    },
    alamatPengguna: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
  },
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { GET as getProfile } from "@/app/api/profile/route";
import { GET as getAddresses, POST as postAddress } from "@/app/api/addresses/route";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";

// ─── Helper ───────────────────────────────────────────────────────────────────

const MOCK_SESSION = { user: { id: "user-uuid-1", email: "user@test.com" } };

function makeRequest(method: string, url: string, body?: Record<string, unknown>): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const MOCK_ADDRESS_PAYLOAD = {
  label_alamat: "Rumah",
  nama_penerima: "Budi Santoso",
  nomor_telepon: "08123456789",
  alamat_lengkap: "Jl. Merdeka No. 1",
  provinsi: "Jawa Barat",
  kecamatan: "Coblong",
  kelurahan: "Dago",
  kota_kabupaten: "Bandung",
  kode_pos: "40135",
};

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 5A — GET /api/profile
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 5A — GET /api/profile (Ambil Data Profil)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-1: Tidak login → 401
  test("TC-1: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await getProfile(makeRequest("GET", "http://localhost/api/profile"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  // TC-2: Login, user ditemukan → return data profil dengan field yang benar
  test("TC-2: login, user ditemukan → return data dengan id, nama, email, alamat, nomor_telp", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "user-uuid-1",
      nama: "Budi",
      email: "user@test.com",
      alamat: "Jl. Merdeka",
      nomor_telp: "08123456789",
    });

    const res = await getProfile(makeRequest("GET", "http://localhost/api/profile"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      id: "user-uuid-1",
      nama: "Budi",
      email: "user@test.com",
      nomor_telp: "08123456789",
    });
  });

  // TC-3: prisma.findUnique dipanggil dengan select field yang benar (whitebox)
  test("TC-3: prisma.findUnique dipanggil dengan select hanya field yang diperlukan", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "user-uuid-1",
      nama: "Budi",
      email: "user@test.com",
      alamat: null,
      nomor_telp: null,
    });

    await getProfile(makeRequest("GET", "http://localhost/api/profile"));

    expect(prisma.pengguna.findUnique).toHaveBeenCalledWith({
      where: { id: "user-uuid-1" },
      select: {
        id: true,
        nama: true,
        email: true,
        alamat: true,
        nomor_telp: true,
      },
    });
  });

  // TC-4: User tidak ditemukan di DB → 404
  test("TC-4: user tidak ditemukan di DB → status 404 'User not found'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);

    const res = await getProfile(makeRequest("GET", "http://localhost/api/profile"));
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("User not found");
  });

  // TC-5: DB error → 500
  test("TC-5: DB error → status 500", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await getProfile(makeRequest("GET", "http://localhost/api/profile"));
    expect(res.status).toBe(500);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 5B — GET /api/addresses
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 5B — GET /api/addresses (Ambil Daftar Alamat)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-6: Tidak login → 401
  test("TC-6: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await getAddresses(makeRequest("GET", "http://localhost/api/addresses"));
    expect(res.status).toBe(401);
  });

  // TC-7: Login, tidak ada alamat → return array kosong
  test("TC-7: login, belum ada alamat → return array kosong []", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.alamatPengguna.findMany as jest.Mock).mockResolvedValue([]);

    const res = await getAddresses(makeRequest("GET", "http://localhost/api/addresses"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual([]);
  });

  // TC-8: Login, ada alamat → diurutkan is_utama desc (whitebox: cek orderBy)
  test("TC-8: findMany dipanggil dengan orderBy is_utama desc", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.alamatPengguna.findMany as jest.Mock).mockResolvedValue([
      { id_alamat: 1, label_alamat: "Rumah", is_utama: true },
      { id_alamat: 2, label_alamat: "Kantor", is_utama: false },
    ]);

    const res = await getAddresses(makeRequest("GET", "http://localhost/api/addresses"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toHaveLength(2);

    // Verifikasi parameter query ke prisma
    expect(prisma.alamatPengguna.findMany).toHaveBeenCalledWith({
      where: { id_user: "user-uuid-1" },
      orderBy: { is_utama: "desc" },
    });
  });

  // TC-9: DB error → 500
  test("TC-9: DB error saat findMany → status 500 'Gagal mengambil alamat'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.alamatPengguna.findMany as jest.Mock).mockRejectedValue(new Error("DB error"));

    const res = await getAddresses(makeRequest("GET", "http://localhost/api/addresses"));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Gagal mengambil alamat");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 5C — POST /api/addresses
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 5C — POST /api/addresses (Tambah Alamat Baru)", () => {
  beforeEach(() => jest.clearAllMocks());

  // TC-10: Tidak login → 401
  test("TC-10: tidak ada session → status 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await postAddress(
      makeRequest("POST", "http://localhost/api/addresses", MOCK_ADDRESS_PAYLOAD)
    );
    expect(res.status).toBe(401);
  });

  // TC-11: Login, semua field valid → alamat tersimpan dengan is_utama: true
  test("TC-11: data valid → prisma.create dipanggil dengan semua field + is_utama: true", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.alamatPengguna.create as jest.Mock).mockResolvedValue({
      id_alamat: 10,
      id_user: "user-uuid-1",
      ...MOCK_ADDRESS_PAYLOAD,
      is_utama: true,
    });

    await postAddress(
      makeRequest("POST", "http://localhost/api/addresses", MOCK_ADDRESS_PAYLOAD)
    );

    expect(prisma.alamatPengguna.create).toHaveBeenCalledWith({
      data: {
        id_user: "user-uuid-1",
        label_alamat: "Rumah",
        nama_penerima: "Budi Santoso",
        nomor_telepon: "08123456789",
        alamat_lengkap: "Jl. Merdeka No. 1",
        provinsi: "Jawa Barat",
        kecamatan: "Coblong",
        kelurahan: "Dago",
        kota_kabupaten: "Bandung",
        kode_pos: "40135",
        is_utama: true,
      },
    });
  });

  // TC-12: Simpan berhasil → response 200 dengan success: true dan data alamat
  test("TC-12: simpan berhasil → status 200, body { success: true, data: alamatBaru }", async () => {
    const mockResult = { id_alamat: 10, ...MOCK_ADDRESS_PAYLOAD, is_utama: true };
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.alamatPengguna.create as jest.Mock).mockResolvedValue(mockResult);

    const res = await postAddress(
      makeRequest("POST", "http://localhost/api/addresses", MOCK_ADDRESS_PAYLOAD)
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({ id_alamat: 10, label_alamat: "Rumah" });
  });

  // TC-13: DB error saat create → 500
  test("TC-13: DB error saat prisma.create → status 500 'Gagal menyimpan alamat'", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.alamatPengguna.create as jest.Mock).mockRejectedValue(new Error("DB error"));

    const res = await postAddress(
      makeRequest("POST", "http://localhost/api/addresses", MOCK_ADDRESS_PAYLOAD)
    );
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Gagal menyimpan alamat");
  });
});