/**
 * UNIT TEST 1 — Auth Login (Credentials Provider)
 * File sumber : app/api/auth/[...nextauth]/route.ts  →  fungsi authorize()
 * + callbacks: signIn(), jwt(), session()
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock prisma & argon2, lalu panggil fungsi secara langsung
 * (tidak perlu HTTP request sungguhan).
 */

import { authOptions } from "@/app/api/auth/[...nextauth]/route";

// ─── Mock eksternal dependency ────────────────────────────────────────────────

jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    pengguna: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  },
}));

jest.mock("argon2", () => ({
  verify: jest.fn(),
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import prisma from "@/lib/prisma";
import argon2 from "argon2";

// ─── Helper: ambil fungsi authorize dari CredentialsProvider ──────────────────

function getAuthorize() {
  const credentialsProvider = authOptions.providers.find(
    (p) => p.id === "credentials"
  ) as any;
  return credentialsProvider.options.authorize as (
    credentials: Record<string, string> | undefined
  ) => Promise<any>;
}

// ─── Helper: ambil callbacks ──────────────────────────────────────────────────

const { signIn: signInCallback, jwt: jwtCallback, session: sessionCallback } =
  authOptions.callbacks as any;

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 1A — authorize() (Credentials Login)
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 1A — authorize() Credentials Login", () => {
  const authorize = getAuthorize();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // TC-1: Email & password kosong → throw error
  test("TC-1: email dan password kosong → melempar error 'wajib diisi'", async () => {
    await expect(
      authorize({ email: "", password: "" })
    ).rejects.toThrow("Email dan Password wajib diisi");
  });

  // TC-2: Credentials undefined → throw error
  test("TC-2: credentials undefined → melempar error 'wajib diisi'", async () => {
    await expect(authorize(undefined)).rejects.toThrow(
      "Email dan Password wajib diisi"
    );
  });

  // TC-3: Email tidak terdaftar di DB → throw error
  test("TC-3: email tidak ditemukan di database → melempar error 'Akun tidak ditemukan'", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      authorize({ email: "tidakada@test.com", password: "password123" })
    ).rejects.toThrow("Akun tidak ditemukan atau silakan masuk dengan Google");
  });

  // TC-4: User ditemukan tapi password null (akun Google) → throw error
  test("TC-4: user ada tapi password null (akun Google) → melempar error 'Akun tidak ditemukan'", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "google@test.com",
      nama: "Google User",
      peran: "user",
      password: null,
    });

    await expect(
      authorize({ email: "google@test.com", password: "password123" })
    ).rejects.toThrow("Akun tidak ditemukan atau silakan masuk dengan Google");
  });

  // TC-5: Email benar tapi password salah → throw error
  test("TC-5: password salah → melempar error 'Password salah'", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "user@test.com",
      nama: "Test User",
      peran: "user",
      password: "$argon2id$hashed",
    });
    (argon2.verify as jest.Mock).mockResolvedValue(false);

    await expect(
      authorize({ email: "user@test.com", password: "salah123" })
    ).rejects.toThrow("Password salah");
  });

  // TC-6: Email dan password benar → return user object
  test("TC-6: kredensial valid → mengembalikan objek user dengan id, email, name, peran", async () => {
    const mockUser = {
      id: "uuid-1",
      email: "user@test.com",
      nama: "Test User",
      peran: "user",
      password: "$argon2id$hashed",
    };
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(mockUser);
    (argon2.verify as jest.Mock).mockResolvedValue(true);

    const result = await authorize({
      email: "user@test.com",
      password: "benar123",
    });

    expect(result).toEqual({
      id: "uuid-1",
      email: "user@test.com",
      name: "Test User",
      peran: "user",
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 1B — signIn() callback (Google Provider)
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 1B — signIn() callback (Google Provider)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Membungkam console.error di Unit 1B agar TC-11 tidak membocorkan log merah
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // Bukan Google provider → langsung return true
  test("TC-7: provider bukan Google → langsung return true tanpa cek DB", async () => {
    const result = await signInCallback({
      user: { email: "user@test.com" },
      account: { provider: "credentials" },
    });
    expect(result).toBe(true);
    expect(prisma.pengguna.findUnique).not.toHaveBeenCalled();
  });

  // Google login, email tidak ada → return false
  test("TC-8: Google login tanpa email → return false", async () => {
    const result = await signInCallback({
      user: { email: null },
      account: { provider: "google" },
    });
    expect(result).toBe(false);
  });

  // Google login, user sudah ada di DB → return true tanpa create
  test("TC-9: Google login, user sudah terdaftar → return true, tidak buat user baru", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-existing",
      email: "exist@google.com",
    });

    const result = await signInCallback({
      user: { email: "exist@google.com", name: "Existing User" },
      account: { provider: "google" },
    });

    expect(result).toBe(true);
    expect(prisma.pengguna.create).not.toHaveBeenCalled();
  });

  // Google login, user belum ada → buat user baru, return true
  test("TC-10: Google login, user belum terdaftar → membuat user baru dan return true", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.pengguna.create as jest.Mock).mockResolvedValue({});

    const result = await signInCallback({
      user: { email: "baru@google.com", name: "Baru User" },
      account: { provider: "google" },
    });

    expect(result).toBe(true);
    expect(prisma.pengguna.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: "baru@google.com",
          peran: "customer",
          password: null,
        }),
      })
    );
  });

  // Google login, gagal create user di DB → return false
  test("TC-11: Google login, gagal simpan ke DB → return false", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.pengguna.create as jest.Mock).mockRejectedValue(
      new Error("DB error")
    );

    const result = await signInCallback({
      user: { email: "error@google.com", name: "Error User" },
      account: { provider: "google" },
    });

    expect(result).toBe(false);
    // Memastikan console.error dipanggil dengan benar saat crash
    expect(console.error).toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 1C — jwt() callback
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 1C — jwt() callback", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // Ada email → query DB dan inject id + peran ke token
  test("TC-12: email ada di user → token di-inject dengan id dan peran dari DB", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "user@test.com",
      nama: "Test User",
      peran: "admin",
    });

    const token = await jwtCallback({
      token: { email: "user@test.com" },
      user: { email: "user@test.com" },
    });

    expect(token.id).toBe("uuid-1");
    expect(token.peran).toBe("admin");
    expect(token.name).toBe("Test User");
  });

  // Tidak ada email → token dikembalikan apa adanya
  test("TC-13: tidak ada email di user maupun token → token dikembalikan tanpa perubahan", async () => {
    const originalToken = { sub: "some-sub" };
    const token = await jwtCallback({
      token: originalToken,
      user: {},
    });

    expect(token).toEqual(originalToken);
    expect(prisma.pengguna.findUnique).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 1D — session() callback
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 1D — session() callback", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // session.user ada → data dari token disalin ke session
  test("TC-14: session.user ada → id dan peran dari token tersalin ke session", async () => {
    const mockSession = {
      user: { name: "", email: "" },
      expires: "2099-01-01",
    };
    const mockToken = {
      id: "uuid-1",
      peran: "user",
      name: "Test User",
      email: "user@test.com",
    };

    const result = await sessionCallback({
      session: mockSession,
      token: mockToken,
    });

    expect((result.user as any).id).toBe("uuid-1");
    expect((result.user as any).peran).toBe("user");
    expect(result.user.name).toBe("Test User");
    expect(result.user.email).toBe("user@test.com");
  });

  // session.user tidak ada → tidak throw, kembalikan session apa adanya
  test("TC-15: session.user tidak ada → session dikembalikan tanpa perubahan", async () => {
    const mockSession = { expires: "2099-01-01" }; // user undefined
    const result = await sessionCallback({
      session: mockSession,
      token: { id: "uuid-1", peran: "user" },
    });

    expect(result).toEqual(mockSession);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 1 (lanjutan) — cabang tambahan authorize / signIn / jwt / session
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 1E — cabang tambahan authentication", () => {
  const authorize = getAuthorize();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  // TC-16: nama null → name fallback ke email
  test("TC-16: authorize, user.nama null → name memakai email", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "u1", email: "a@test.com", nama: null, password: "hash", peran: "customer",
    });
    (argon2.verify as jest.Mock).mockResolvedValue(true);

    const result = await authorize({ email: "a@test.com", password: "pw" });

    expect(result).toMatchObject({ id: "u1", email: "a@test.com", name: "a@test.com", peran: "customer" });
  });

  // TC-17: nama & email null → fallback "User"
  test("TC-17: authorize, nama dan email null → name 'User'", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "u1", email: null, nama: null, password: "hash", peran: "customer",
    });
    (argon2.verify as jest.Mock).mockResolvedValue(true);

    const result = await authorize({ email: "a@test.com", password: "pw" });

    expect(result.name).toBe("User");
  });

  // TC-18: signIn Google tanpa email → false
  test("TC-18: signIn Google, user tanpa email → return false, DB tidak dipanggil", async () => {
    const result = await signInCallback({
      user: { name: "Tanpa Email" },
      account: { provider: "google" },
    });

    expect(result).toBe(false);
    expect(prisma.pengguna.findUnique).not.toHaveBeenCalled();
  });

  // TC-19: signIn Google, user sudah terdaftar → tidak membuat user baru
  test("TC-19: signIn Google, user sudah terdaftar → tidak create, return true", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({ id: "u1", email: "ada@test.com" });

    const result = await signInCallback({
      user: { email: "ada@test.com", name: "Ada" },
      account: { provider: "google" },
    });

    expect(result).toBe(true);
    expect(prisma.pengguna.create).not.toHaveBeenCalled();
  });

  // TC-20: signIn provider lain (credentials) → langsung true
  test("TC-20: signIn provider credentials → return true tanpa akses DB", async () => {
    const result = await signInCallback({
      user: { email: "a@test.com" },
      account: { provider: "credentials" },
    });

    expect(result).toBe(true);
    expect(prisma.pengguna.findUnique).not.toHaveBeenCalled();
  });

  // TC-21: Google user tanpa nama → nama diambil dari bagian lokal email
  test("TC-21: signIn Google, user.name kosong → nama dari bagian sebelum '@' email", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.pengguna.create as jest.Mock).mockResolvedValue({});

    const result = await signInCallback({
      user: { email: "budi@test.com" },
      account: { provider: "google" },
    });

    expect(result).toBe(true);
    expect(prisma.pengguna.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ nama: "budi" }) })
    );
  });

  // TC-22: jwt — email dari token, user tidak ada (request berikutnya)
  test("TC-22: jwt, hanya token.email (tanpa user) → data diambil dari DB", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "u9", email: "t@test.com", nama: "Tono", peran: "admin",
    });

    const token = await jwtCallback({ token: { email: "t@test.com" }, user: undefined });

    expect(prisma.pengguna.findUnique).toHaveBeenCalledWith({ where: { email: "t@test.com" } });
    expect(token).toMatchObject({ id: "u9", peran: "admin", name: "Tono", email: "t@test.com" });
  });

  // TC-23: jwt — user tidak ada di DB → token tidak diubah
  test("TC-23: jwt, email ada tapi user tidak ada di DB → token tidak diubah", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);

    const token = await jwtCallback({ token: { email: "x@test.com" }, user: undefined });

    expect(token).toEqual({ email: "x@test.com" });
  });

  // TC-24: jwt — nama null → name fallback ke email, lalu "User"
  test("TC-24: jwt, dbUser.nama null → token.name memakai email; email juga null → 'User'", async () => {
    (prisma.pengguna.findUnique as jest.Mock)
      .mockResolvedValueOnce({ id: "u1", email: "e@test.com", nama: null, peran: "customer" })
      .mockResolvedValueOnce({ id: "u2", email: null, nama: null, peran: "customer" });

    const t1 = await jwtCallback({ token: {}, user: { email: "e@test.com" } });
    const t2 = await jwtCallback({ token: {}, user: { email: "z@test.com" } });

    expect(t1.name).toBe("e@test.com");
    expect(t2.name).toBe("User");
  });

  // TC-25: session — token tanpa name/email → fallback "User" dan ""
  test("TC-25: session, token tanpa name/email → name 'User', email ''", async () => {
    const result = await sessionCallback({
      session: { user: { name: "x", email: "x" } },
      token: { id: "u1", peran: "customer" },
    });

    expect(result.user.name).toBe("User");
    expect(result.user.email).toBe("");
  });

  // TC-26: email ada tapi password kosong → error wajib diisi
  test("TC-26: authorize, password kosong → throw 'Email dan Password wajib diisi'", async () => {
    await expect(authorize({ email: "a@test.com", password: "" })).rejects.toThrow(
      "Email dan Password wajib diisi"
    );
  });

  // TC-27: signIn tanpa account → langsung true
  test("TC-27: signIn tanpa account → return true", async () => {
    const result = await signInCallback({ user: { email: "a@test.com" }, account: null });

    expect(result).toBe(true);
  });
});

