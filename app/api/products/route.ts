import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import prisma from '@/lib/prisma';
import { vectorizeProduct } from '@/lib/recommendation/vectorizer';
import { parseFilterProduk } from '@/lib/produk-filter';

export const dynamic = 'force-dynamic';

// "" / null → kosongkan relasi; angka valid → ID
const optionalId = (v: unknown) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
};

// Ukuran/berat per produk disimpan di kolom satuan_produk + unit_nama (bukan di deskripsi)
const sizeFields = (data: Record<string, unknown>) => {
    const out: { satuan_produk?: number | null; unit_nama?: string } = {};
    if ('satuan_produk' in data) {
        const n = Number(data.satuan_produk);
        out.satuan_produk = data.satuan_produk === null || data.satuan_produk === '' || !Number.isFinite(n) || n <= 0
            ? null
            : Math.round(n);
    }
    if ('unit_nama' in data && typeof data.unit_nama === 'string' && data.unit_nama.trim()) {
        out.unit_nama = data.unit_nama.trim();
    }
    return out;
};

// Promo: is_promo + harga_promo (harga coret). harga_promo diset lewat SQL mentah karena belum ada di Prisma client.
const promoFields = (data: Record<string, unknown>) => {
    const promoNum = Number(data.harga_promo);
    const harga = Number(data.harga);
    const aktif = data.is_promo === true && Number.isFinite(promoNum) && promoNum > 0 && promoNum < harga;
    return { is_promo: aktif, harga_promo: aktif ? promoNum : null };
};
const savePromo = async (id: number, promo: { harga_promo: number | null }) => {
    await prisma.$executeRaw`UPDATE "public"."produk" SET "harga_promo" = ${promo.harga_promo}::numeric WHERE "id_produk" = ${id}::int`;
};

// Kelompok bahan & wilayah dipakai engine rekomendasi; hanya diubah kalau dikirim
const relationFields = (data: Record<string, unknown>) => ({
    ...('kelompok' in data ? { kelompok_bahan_pangan: optionalId(data.kelompok) } : {}),
    ...('wilayah' in data ? { id_wilayah: optionalId(data.wilayah) } : {}),
});

// Tambah/ubah/hapus produk khusus admin. GET (katalog) tetap publik.
async function requireAdmin(): Promise<NextResponse | null> {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (session.user.peran !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    return null;
}

// Perbarui item vector produk supaya rekomendasi ikut data terbaru. Gagal tidak menggagalkan simpan.
const refreshVector = (id: number) =>
    vectorizeProduct(id).catch((e) => console.error('Gagal vectorize produk:', e));

export async function GET(req: Request) {
    const filter = parseFilterProduk(new URL(req.url).searchParams);
    if (!filter.ok) return NextResponse.json({error: filter.error}, {status: 400});

    try {
        // 1. Coba ambil data pakai Prisma
        const products = await prisma.produk.findMany({
            where: filter.where,
            orderBy: { id_produk: 'desc' }
        });
        const promoRows = await prisma.$queryRaw<{ id_produk: number; harga_promo: unknown }[]>`
            SELECT id_produk, harga_promo FROM "public"."produk" WHERE harga_promo IS NOT NULL`;
        const promoMap = new Map(promoRows.map((r) => [r.id_produk, Number(r.harga_promo)]));

        // 2. KASIH LOG: Cek di terminal VS Code kamu, muncul gak angkanya?
        console.log("Jumlah produk ditemukan Prisma:", products.length);

        return NextResponse.json(products.map((p) => ({ ...p, harga_promo: promoMap.get(p.id_produk) ?? null })));
    } catch (error: any) {
        console.error("Prisma Error:", error.message);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const denied = await requireAdmin();
    if (denied) return denied;
    try {
        const data = await req.json();
        const promo = promoFields(data);

        const product = await prisma.produk.create({
            data: {
                is_promo: promo.is_promo,
                nama_produk: data.nama,          // Membaca 'nama' dari frontend
                harga: Number(data.harga),       // Dipaksa jadi angka
                stok: Number(data.stok),         // Dipaksa jadi angka
                deskripsi: data.deskripsi,
                gambar_url: data.gambar,        // Membaca 'gambar' dari frontend
                ...sizeFields(data),
                ...relationFields(data),
            }
        });
        await savePromo(product.id_produk, promo);
        await refreshVector(product.id_produk);
        return NextResponse.json(product);
    } catch (error: any) {
        return NextResponse.json({ error: "Gagal simpan: " + error.message }, { status: 500 });
    }
}

export async function PUT(req: Request) {
    const denied = await requireAdmin();
    if (denied) return denied;
    try {
        const data = await req.json();
        const promo = promoFields(data);
        // Kosongkan harga promo dulu supaya constraint harga_promo < harga aman saat harga diturunkan
        await savePromo(Number(data.id), { harga_promo: null });
        const product = await prisma.produk.update({
            where: { id_produk: Number(data.id) },
            data: {
                is_promo: promo.is_promo,
                nama_produk: data.nama,
                harga: Number(data.harga),
                stok: Number(data.stok),
                deskripsi: data.deskripsi,
                gambar_url: data.gambar,
                ...sizeFields(data),
                ...relationFields(data),
            }
        });
        await savePromo(product.id_produk, promo);
        await refreshVector(product.id_produk);
        return NextResponse.json(product);
    } catch (error: any) {
        return NextResponse.json({ error: "Gagal update: " + error.message }, { status: 500 });
    }
}

export async function DELETE(req: Request) {
    const denied = await requireAdmin();
    if (denied) return denied;
    try {
        const url = new URL(req.url);
        const id = url.searchParams.get("id");
        if (!id) throw new Error("ID tidak valid");
        await prisma.produk.delete({
            where: { id_produk: Number(id) }
        });
        return NextResponse.json({ success: true });
    } catch (error: any) {
        return NextResponse.json({ error: "Gagal menghapus: " + error.message }, { status: 500 });
    }
}