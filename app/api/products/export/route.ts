import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parseFilterProduk } from "@/lib/produk-filter";

export const dynamic = 'force-dynamic';

function selCsv(nilai: unknown): string {
    if (nilai === null || nilai === undefined) return '';
    let teks = nilai instanceof Date ? nilai.toISOString() : String(nilai);
    if (/^[=+\-@]/.test(teks)) teks = "'" + teks;
    if (/[",\r\n]/.test(teks)) teks = `"${teks.replace(/"/g, '""')}"`;
    return teks;
}

export async function GET(req: Request) {
    const filter = parseFilterProduk(new URL(req.url).searchParams);
    if (!filter.ok) return NextResponse.json({ error: filter.error }, { status: 400 });

    try {
        const products = await prisma.produk.findMany({
            where: filter.where,
            orderBy: { id_produk: 'desc' }
        });

        const header = ["id_produk", "nama_produk", "harga", "stok", "is_promo", "satuan_produk", "unit_nama", "dibuat_pada"];
        const baris = products.map((p) => [
            p.id_produk, p.nama_produk, p.harga.toString(), p.stok, p.is_promo, p.satuan_produk, p.unit_nama, p.dibuat_pada
        ] .map(selCsv).join(","));

        const csv = "\uFEFF" + [header.join(","), ...baris].join("\r\n");
        const tanggal = new Date().toISOString().slice(0, 10);
        return new NextResponse(csv, {
            status: 200,
            headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": `attachment; filename="produk-${tanggal}.csv"`,
            },
        });
    } catch (error) {
        console.error("Export CSV error:", error);
        return NextResponse.json({ error: "Gagal membuat CSV" }, { status: 500 });
    }
}
