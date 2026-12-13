/**
 * UNIT TEST 3 — Reset Password
 * Mencakup dua route sekaligus karena keduanya satu alur bisnis:
 *
 *   Unit 3A — POST /api/reset-password          (request token)
 *   Unit 3B — POST /api/reset-password/confirm  (konfirmasi & ganti password)
 *
 * File sumber :
 *   app/api/reset-password/route.ts
 *   app/api/reset-password/confirm/route.ts
 *
 * Framework   : Jest + ts-jest
 * Strategy    : Mock prisma, argon2, crypto, dan sendEmail.
 *               Panggil handler POST langsung tanpa HTTP server.
 *
 * Jalur kode Unit 3A:
 *   [1] Email tidak ditemukan di DB → pura-pura sukses (anti-enumeration)
 *   [2] Email ditemukan → generate token → simpan ke DB → kirim email → 200
 *   [3] DB error saat update → 500
 *
 * Jalur kode Unit 3B:
 *   [4] Token atau password tidak dikirim → 400
 *   [5] Token tidak valid / sudah expired → 401
 *   [6] Token valid → hash password baru → update DB → hapus token → 200
 *   [7] DB error saat update → 500
 */

// ─── Mock eksternal dependency ────────────────────────────────────────────────

jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    pengguna: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock("argon2", () => ({
  hash: jest.fn(),
}));

jest.mock("@/lib/nodemailer", () => ({
  sendEmail: jest.fn(),
}));

// Mock crypto agar token deterministik (bisa di-assert)
jest.mock("crypto", () => ({
  ...jest.requireActual("crypto"),
  randomBytes: jest.fn(() => ({
    toString: () => "mockedresettoken1234567890abcdef",
  })),
}));

// ─── Import setelah mock ───────────────────────────────────────────────────────

import { POST as requestReset } from "@/app/api/reset-password/route";
import { POST as confirmReset } from "@/app/api/reset-password/confirm/route";
import prisma from "@/lib/prisma";
import argon2 from "argon2";
import { sendEmail } from "@/lib/nodemailer";

// ─── Helper: buat Request object ─────────────────────────────────────────────

function makeRequest(url: string, body: Record<string, unknown>): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 3A — POST /api/reset-password  (Request Token)
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 3A — POST /api/reset-password (Request Token)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Membungkam console.error agar terminal bersih dari log merah
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    // Mengembalikan fungsi console asli setelah satu test case selesai
    jest.restoreAllMocks();
  });

  // ── TC-1: Email tidak terdaftar → tetap return 200 (anti-enumeration) ─────
  test("TC-1: email tidak terdaftar → return 404 'Email tidak terdaftar' tanpa membuat token/kirim email", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue(null);

    const req = makeRequest("http://localhost/api/reset-password", {
      email: "tidakada@test.com",
    });

    const res = await requestReset(req);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error).toBe("Email tidak terdaftar");

    // Token tidak boleh dibuat dan DB tidak boleh diupdate
    expect(prisma.pengguna.update).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  // ── TC-2: Email terdaftar → reset token disimpan ke DB ────────────────────
  test("TC-2: email terdaftar → prisma.update dipanggil dengan reset_token dan reset_token_expiry", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "ada@test.com",
    });
    (prisma.pengguna.update as jest.Mock).mockResolvedValue({});
    (sendEmail as jest.Mock).mockResolvedValue({ success: true });

    const req = makeRequest("http://localhost/api/reset-password", {
      email: "ada@test.com",
    });

    await requestReset(req);

    expect(prisma.pengguna.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: "ada@test.com" },
        data: expect.objectContaining({
          reset_token: "mockedresettoken1234567890abcdef",
          reset_token_expiry: expect.any(Date),
        }),
      })
    );

    // Pastikan expiry ~1 jam ke depan
    const callData = (prisma.pengguna.update as jest.Mock).mock.calls[0][0].data;
    const now = Date.now();
    const expiryMs = callData.reset_token_expiry.getTime();
    expect(expiryMs).toBeGreaterThan(now + 3500000); // minimal ~58 menit
    expect(expiryMs).toBeLessThan(now + 3700000);    // maksimal ~61 menit
  });

  // ── TC-3: Email terdaftar → email reset dikirim ke alamat yang benar ──────
  test("TC-3: email terdaftar → sendEmail dipanggil dengan alamat dan subjek yang benar", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "ada@test.com",
    });
    (prisma.pengguna.update as jest.Mock).mockResolvedValue({});
    (sendEmail as jest.Mock).mockResolvedValue({ success: true });

    const req = makeRequest("http://localhost/api/reset-password", {
      email: "ada@test.com",
    });

    await requestReset(req);

    expect(sendEmail).toHaveBeenCalledWith(
      "ada@test.com",
      "Reset Password Akun Panganesia",
      expect.stringContaining("mockedresettoken1234567890abcdef")
    );
  });

  // ── TC-4: Email terdaftar, semua sukses → response 200 ───────────────────
  test("TC-4: semua langkah sukses → status 200 dan success true", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "ada@test.com",
    });
    (prisma.pengguna.update as jest.Mock).mockResolvedValue({});
    (sendEmail as jest.Mock).mockResolvedValue({ success: true });

    const req = makeRequest("http://localhost/api/reset-password", {
      email: "ada@test.com",
    });

    const res = await requestReset(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe("Email reset password terkirim!");
  });

  // ── TC-5: DB error saat update → 500 ─────────────────────────────────────
  test("TC-5: DB error saat prisma.update → status 500", async () => {
    (prisma.pengguna.findUnique as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "ada@test.com",
    });
    (prisma.pengguna.update as jest.Mock).mockRejectedValue(
      new Error("DB error")
    );

    const req = makeRequest("http://localhost/api/reset-password", {
      email: "ada@test.com",
    });

    const res = await requestReset(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
//  UNIT 3B — POST /api/reset-password/confirm  (Konfirmasi & Ganti Password)
// ─────────────────────────────────────────────────────────────────────────────

describe("Unit 3B — POST /api/reset-password/confirm (Konfirmasi Token)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // ── TC-6: Token atau password tidak dikirim → 400 ─────────────────────────
  test("TC-6: token kosong → status 400 dan pesan 'Data tidak lengkap'", async () => {
    const req = makeRequest("http://localhost/api/reset-password/confirm", {
      token: "",
      password: "newpassword123",
    });

    const res = await confirmReset(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("Data tidak lengkap");
  });

  test("TC-7: password kosong → status 400 dan pesan 'Data tidak lengkap'", async () => {
    const req = makeRequest("http://localhost/api/reset-password/confirm", {
      token: "validtoken123",
      password: "",
    });

    const res = await confirmReset(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("Data tidak lengkap");
  });

  // ── TC-8: Token tidak valid atau sudah expired → 401 ─────────────────────
  test("TC-8: token tidak ditemukan di DB (tidak valid/expired) → status 401", async () => {
    (prisma.pengguna.findFirst as jest.Mock).mockResolvedValue(null);

    const req = makeRequest("http://localhost/api/reset-password/confirm", {
      token: "tokenexpired123",
      password: "newpassword123",
    });

    const res = await confirmReset(req);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error).toBe("Token tidak valid atau sudah kadaluarsa!");

    // Pastikan update tidak dipanggil
    expect(prisma.pengguna.update).not.toHaveBeenCalled();
  });

  // ── TC-9: Token valid → query DB menggunakan filter expiry yang benar ──────
  test("TC-9: token valid → findFirst dipanggil dengan filter reset_token_expiry gt now", async () => {
    (prisma.pengguna.findFirst as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "user@test.com",
      reset_token: "validtoken123",
    });
    (argon2.hash as jest.Mock).mockResolvedValue("$argon2id$newhash");
    (prisma.pengguna.update as jest.Mock).mockResolvedValue({});

    const req = makeRequest("http://localhost/api/reset-password/confirm", {
      token: "validtoken123",
      password: "newpassword123",
    });

    await confirmReset(req);

    expect(prisma.pengguna.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          reset_token: "validtoken123",
          reset_token_expiry: expect.objectContaining({ gt: expect.any(Date) }),
        }),
      })
    );
  });

  // ── TC-10: Token valid → password baru di-hash dan DB diupdate ────────────
  test("TC-10: token valid → password baru di-hash, DB diupdate, reset_token dihapus (null)", async () => {
    (prisma.pengguna.findFirst as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "user@test.com",
      reset_token: "validtoken123",
    });
    (argon2.hash as jest.Mock).mockResolvedValue("$argon2id$newhash");
    (prisma.pengguna.update as jest.Mock).mockResolvedValue({});

    const req = makeRequest("http://localhost/api/reset-password/confirm", {
      token: "validtoken123",
      password: "newpassword123",
    });

    await confirmReset(req);

    expect(argon2.hash).toHaveBeenCalledWith("newpassword123");
    expect(prisma.pengguna.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: "user@test.com" },
        data: expect.objectContaining({
          password: "$argon2id$newhash",
          reset_token: null,
          reset_token_expiry: null,
        }),
      })
    );
  });

  // ── TC-11: Token valid, semua sukses → 200 ────────────────────────────────
  test("TC-11: semua langkah sukses → status 200 dan pesan 'Password berhasil diperbarui'", async () => {
    (prisma.pengguna.findFirst as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "user@test.com",
      reset_token: "validtoken123",
    });
    (argon2.hash as jest.Mock).mockResolvedValue("$argon2id$newhash");
    (prisma.pengguna.update as jest.Mock).mockResolvedValue({});

    const req = makeRequest("http://localhost/api/reset-password/confirm", {
      token: "validtoken123",
      password: "newpassword123",
    });

    const res = await confirmReset(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe("Password berhasil diperbarui!");
  });

  // ── TC-12: DB error saat update password → 500 ────────────────────────────
  test("TC-12: DB error saat prisma.update password → status 500", async () => {
    (prisma.pengguna.findFirst as jest.Mock).mockResolvedValue({
      id: "uuid-1",
      email: "user@test.com",
      reset_token: "validtoken123",
    });
    (argon2.hash as jest.Mock).mockResolvedValue("$argon2id$newhash");
    (prisma.pengguna.update as jest.Mock).mockRejectedValue(
      new Error("DB update failed")
    );

    const req = makeRequest("http://localhost/api/reset-password/confirm", {
      token: "validtoken123",
      password: "newpassword123",
    });

    const res = await confirmReset(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});