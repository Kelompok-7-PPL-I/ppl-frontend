import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { parseId } from '@/lib/soft-delete';

export const dynamic = 'force-dynamic';

export async function GET(
    _req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const id = parseId((await params).id);
        if (id === null) {
            return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });
        }

        const produk = await prisma.produk.findUnique({ where: { id_produk: id } });
        if (!produk || produk.dihapus_pada !== null) {
            return NextResponse.json({ error: 'Produk tidak ditemukan' }, { status: 404 });
        }

        const promoRows = await prisma.$queryRaw<{ harga_promo: unknown }[]>`
            SELECT harga_promo FROM "public"."produk" WHERE id_produk = ${id} AND harga_promo IS NOT NULL`;
        const harga_promo = promoRows.length ? Number(promoRows[0].harga_promo) : null;

        return NextResponse.json({ ...produk, harga_promo });
    } catch (error: any) {
        console.error('[Product Detail Error]', error.message);
        return NextResponse.json({ error: 'Gagal memuat produk' }, { status: 500 });
    }
}
