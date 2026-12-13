/**
 * UNIT TEST 13 — Profile (GET /api/profile)
 * File sumber : app/api/profile/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock getServerSession dan prisma. Panggil handler GET langsung.
 *
 * Jalur kode yang diuji:
 *   [auth]  Tidak login / session tanpa user / user tanpa id → 401
 *   [GET]   Pengguna ditemukan → 200 + data profil, query memakai select kolom yang benar
 *   [GET]   Pengguna tidak ditemukan → 404
 *   [GET]   DB error → 500
 */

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
  },
}));

import { GET } from "@/app/api/profile/route";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";

const MOCK_SESSION = { user: { id: "user-uuid-1", email: "user@test.com" } };

const makeRequest = () => new Request("http://localhost/api/profile");

describe("Unit 13 — GET /api/profile (Ambil Profil)", () => {
  beforeEach(() => jest.clearAllMocks());

  test("TC-1: tidak ada session → 401 Unauthorized, DB tidak dipanggil", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe("Unauthorized");
    expect(prisma.pengguna.findUnique).not.toHaveBeenCalled();
  });

  test("TC-2: session tanpa user → 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue({});

    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
  });

  test("TC-3: session.user tanpa id → 401", async () => {
    (getServerSession as jest.Mock).mockResolvedValue({ user: { email: "x@test.com" } });

    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
    expect(prisma.pengguna.findUnique).not.toHaveBeenCalled();
  });

  test("TC-4: pengguna ditemukan → 200 + data profil", async () => {
    const profil = {
      id: "user-uuid-1",
      nama: "Budi",
      email: "user@test.com",
      alamat: "Jl. Merdeka 1",
      nomor_telp: "08123456789",
    };
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(profil);

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual(profil);
  });

  test("TC-5: query findUnique memakai id dari session dan select kolom profil saja (tanpa password)", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({ id: "user-uuid-1" });

    await GET(makeRequest());

    expect(prisma.pengguna.findUnique).toHaveBeenCalledWith({
      where: { id: "user-uuid-1" },
      select: { id: true, nama: true, email: true, alamat: true, nomor_telp: true },
    });
  });

  test("TC-6: pengguna tidak ada di DB → 404 User not found", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("User not found");
  });

  test("TC-7: DB error → 500 dengan pesan error", async () => {
    (getServerSession as jest.Mock).mockResolvedValue(MOCK_SESSION);
    (prisma.pengguna.findUnique as jest.Mock).mockRejectedValue(new Error("DB down"));

    const res = await GET(makeRequest());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("DB down");
  });
});
