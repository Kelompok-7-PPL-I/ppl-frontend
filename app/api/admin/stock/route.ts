import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";
import {
  LOW_STOCK_THRESHOLD,
  applyStockDelta,
  countsAgainstStock,
  stockDelta,
  type StockLine,
} from "@/lib/stock";

export const dynamic = "force-dynamic";

async function requireAdmin(): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.peran !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

/** GET /api/admin/stock → daftar produk yang stoknya menipis (untuk notifikasi admin). */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const products = await prisma.produk.findMany({
      where: { dihapus_pada: null, stok: { lte: LOW_STOCK_THRESHOLD } },
      select: { id_produk: true, nama_produk: true, stok: true, satuan_produk: true, unit_nama: true },
      orderBy: { stok: "asc" },
    });
    return NextResponse.json({ threshold: LOW_STOCK_THRESHOLD, products });
  } catch (error) {
    console.error("Low stock error:", error);
    return NextResponse.json({ error: "Gagal memuat stok" }, { status: 500 });
  }
}

/**
 * POST /api/admin/stock
 * Dipanggil halaman admin setelah menambah/mengedit pesanan langsung lewat Supabase.
 * Body: { id_pesanan, before?: { status_pembayaran, order_status, items: [{ id_produk, kuantitas }] } }
 * Kondisi "after" dibaca dari DB, lalu stok disesuaikan sebesar selisihnya.
 */
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const idPesanan = Number(body?.id_pesanan);
    if (!Number.isInteger(idPesanan)) {
      return NextResponse.json({ error: "ID pesanan tidak valid" }, { status: 400 });
    }

    const order = await prisma.pesanan.findUnique({
      where: { id_pesanan: idPesanan },
      select: {
        status_pembayaran: true,
        order_status: true,
        item_pesanan: { select: { id_produk: true, kuantitas: true } },
      },
    });
    if (!order) return NextResponse.json({ error: "Pesanan tidak ditemukan" }, { status: 404 });

    const before = body?.before;
    const beforeLines: StockLine[] =
      before && countsAgainstStock(before.status_pembayaran, before.order_status)
        ? (before.items ?? []).map((i: any) => ({ id_produk: Number(i.id_produk), kuantitas: Number(i.kuantitas) }))
        : [];
    const afterLines: StockLine[] = countsAgainstStock(order.status_pembayaran, order.order_status)
      ? order.item_pesanan.map((i) => ({ id_produk: i.id_produk, kuantitas: i.kuantitas }))
      : [];

    const delta = stockDelta(beforeLines, afterLines);
    await prisma.$transaction(async (tx) => applyStockDelta(tx, delta));

    return NextResponse.json({ success: true, adjusted: Object.fromEntries(delta) });
  } catch (error) {
    console.error("Stock adjust error:", error);
    return NextResponse.json({ error: "Gagal menyesuaikan stok" }, { status: 500 });
  }
}
