import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/require-admin';
import { parseId } from '@/lib/soft-delete';

/**
 * POST /api/products/[id]/restore — pulihkan produk yang di-soft-delete (admin).
 *  400 ID tidak valid · 404 ID tidak ada · 409 produk tidak sedang terhapus · 200 dipulihkan.
 */
export async function POST(
    _req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    const denied = await requireAdmin();
    if (denied) return denied;
    try {
        const id = parseId((await params).id);
        if (id === null) {
            return NextResponse.json({ error: 'ID tidak valid' }, { status: 400 });
        }

        const produk = await prisma.produk.findUnique({
            where: { id_produk: id },
            select: { id_produk: true, dihapus_pada: true },
        });
        if (!produk) {
            return NextResponse.json({ error: 'Produk tidak ditemukan' }, { status: 404 });
        }
        if (produk.dihapus_pada === null) {
            return NextResponse.json({ error: 'Produk tidak sedang dihapus' }, { status: 409 });
        }

        // Hanya penanda yang dikosongkan; seluruh kolom lain tidak disentuh, jadi isinya utuh
        const dipulihkan = await prisma.produk.update({
            where: { id_produk: id },
            data: { dihapus_pada: null },
        });
        return NextResponse.json({ success: true, data: dipulihkan });
    } catch (error: any) {
        return NextResponse.json({ error: 'Gagal memulihkan: ' + error.message }, { status: 500 });
    }
}
