import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';

const CONFIRM_TEXT = 'HAPUS SEMUA PESANAN';

/**
 * Alat bantu development: hapus SEMUA pesanan (+ item & ulasannya).
 * Dikunci supaya tidak bisa terpanggil sembarangan:
 * - mati di production
 * - hanya admin yang login
 * - hanya POST (bukan GET, jadi tidak ter-trigger dari link/prefetch)
 * - wajib body { "confirm": "HAPUS SEMUA PESANAN" }
 */
export async function POST(req: Request) {
    if (process.env.NODE_ENV === 'production') {
        return NextResponse.json({ error: 'Tidak tersedia di production' }, { status: 404 });
    }

    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (session.user.peran !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => null);
    if (body?.confirm !== CONFIRM_TEXT) {
        return NextResponse.json(
            { error: `Kirim body { "confirm": "${CONFIRM_TEXT}" } untuk menghapus semua pesanan` },
            { status: 400 }
        );
    }

    try {
        await prisma.$transaction([
            prisma.ulasan.deleteMany({}),
            prisma.itemPesanan.deleteMany({}),
            prisma.pesanan.deleteMany({}),
        ]);
        return NextResponse.json({ message: 'Semua pesanan dihapus' });
    } catch (e) {
        console.error('Clean orders error:', e);
        return NextResponse.json({ error: 'Gagal menghapus pesanan' }, { status: 500 });
    }
}
