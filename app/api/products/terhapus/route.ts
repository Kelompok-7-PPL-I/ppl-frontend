import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/require-admin';

export const dynamic = 'force-dynamic';

export async function GET() {
    const denied = await requireAdmin();
    if (denied) return denied;
    try {
        const data = await prisma.produk.findMany({
            where: { dihapus_pada: { not: null } },
            select: { id_produk: true, nama_produk: true, dihapus_pada: true },
            orderBy: { dihapus_pada: 'desc' },
        });
        return NextResponse.json({ data, total: data.length });
    } catch (error: any) {
        return NextResponse.json({ error: 'Gagal memuat produk terhapus' }, { status: 500 });
    }
}
