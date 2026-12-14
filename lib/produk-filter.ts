import type { Prisma } from "@prisma/client";

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/; //ini untuk pola yang YYYY-MM-DD

function parseTanggal(teks: string): Date | null {
    if (!POLA_TANGGAL.test(teks)) return null;
    const d = new Date(`${teks}T00:00:00+07:00`);
    if (Number.isNaN(d.getTime())) return null;
    const [th, bl, tg] = teks.split("-").map(Number);
    const cek = new Date(Date.UTC(th, bl - 1, tg));
    if (cek.getUTCFullYear() !== th || cek.getUTCMonth() !== bl - 1 || cek.getUTCDate() !== tg) return null;
    return d;
}

type HasilFilter =
    | { ok: true; where: Prisma.ProdukWhereInput }
    | { ok: false; error: string };

export function parseFilterProduk(sp: URLSearchParams): HasilFilter {
    const promo = sp.get("promo");
    const dariTeks = sp.get("dari");
    const sampaiTeks = sp.get("sampai");

    const where: Prisma.ProdukWhereInput = {};

    if (promo !== null) {
        if (promo !== "true" && promo !== "false")
            return { ok: false, error: "Parameter 'promo' harus 'true' atau 'false'" };
        where.is_promo = promo === "true";
    }

    let dari: Date | null = null;
    let sampai: Date | null = null;
    if (dariTeks !== null) {
        dari = parseTanggal(dariTeks);
        if (!dari) return { ok: false, error: "Parameter 'dari' harus tanggal valid berformat YYYY-MM-DD" };
    }
    if (sampaiTeks !== null) {
        sampai = parseTanggal(sampaiTeks);
        if (!sampai) return { ok: false, error: "Parameter 'sampai' harus tanggal valid berformat YYYY-MM-DD" };
    }
    if (dari && sampai && dari > sampai)
        return { ok: false, error: "Tanggal 'dari' tidak boleh setelah tanggal 'sampai'" };

    if (dari || sampai) {
        where.dibuat_pada = {
            ...(dari ? { gte: dari } : {}),
            ...(sampai ? { lt: new Date(sampai.getTime() + 24 * 60 * 60 * 1000) } : {}),
        };
    }

    return { ok: true, where };
}