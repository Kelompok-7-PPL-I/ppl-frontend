import { effectivePrice, getPromoPrices } from "@/lib/pricing";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || !session.user || !(session.user as any).id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const userId = (session.user as any).id;

        const cartItems = await prisma.keranjang.findMany({
            where: { id_user: userId },
            include: { produk: true },
            orderBy: { dibuat_pada: 'asc' }
        });

        // Harga di keranjang ikut harga promo kalau produknya sedang promo
        const promoPrices = await getPromoPrices(cartItems.map(item => item.id_produk));

        // Format for frontend
        const formattedItems = cartItems.map(item => ({
            id_keranjang: item.id_keranjang,
            id_produk: item.id_produk,
            name: item.produk.nama_produk,
            price: effectivePrice(Number(item.produk.harga), promoPrices.get(item.id_produk)),
            originalPrice: promoPrices.has(item.id_produk) ? Number(item.produk.harga) : null,
            quantity: item.jumlah,
            stok: item.produk.stok,
            satuan_produk: item.produk.satuan_produk,
            unit_nama: item.produk.unit_nama,
            image: item.produk.gambar_url || "https://images.unsplash.com/photo-1551754655-cd27e38d2076?w=400",
            checked: true // Default to true for frontend logic
        }));

        return NextResponse.json(formattedItems);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || !session.user || !(session.user as any).id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const userId = (session.user as any).id;
        const body = await request.json();
        const id_produk = Number(body.id_produk);
        const quantity = Number(body.quantity ?? 1);
        if (!Number.isInteger(quantity) || quantity < 1) {
            return NextResponse.json({ error: "Jumlah tidak valid" }, { status: 400 });
        }

        const produk = await prisma.produk.findUnique({ where: { id_produk }, select: { stok: true, dihapus_pada: true } });
        if (!produk || produk.dihapus_pada) return NextResponse.json({ error: "Produk tidak ditemukan" }, { status: 404 });
        if (produk.stok <= 0) return NextResponse.json({ error: "Stok produk habis" }, { status: 400 });

        // Cek jika produk sudah ada di keranjang
        const existingItem = await prisma.keranjang.findFirst({
            where: { id_user: userId, id_produk: Number(id_produk) }
        });

        // Jumlah di keranjang tidak boleh melebihi stok
        if ((existingItem?.jumlah ?? 0) + quantity > produk.stok) {
            return NextResponse.json(
                { error: `Stok tidak cukup (sisa ${produk.stok}${existingItem ? `, sudah ${existingItem.jumlah} di keranjang` : ""})` },
                { status: 400 }
            );
        }

        let cartItem;
        if (existingItem) {
            cartItem = await prisma.keranjang.update({
                where: { id_keranjang: existingItem.id_keranjang },
                data: { jumlah: existingItem.jumlah + quantity }
            });
        } else {
            cartItem = await prisma.keranjang.create({
                data: {
                    id_user: userId,
                    id_produk: Number(id_produk),
                    jumlah: quantity
                }
            });
        }

        return NextResponse.json(cartItem);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function PUT(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || !session.user || !(session.user as any).id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id_keranjang, quantity } = await request.json();
        const qty = Number(quantity);

        if (!Number.isInteger(qty) || qty < 1) {
            return NextResponse.json({ error: "Quantity must be at least 1" }, { status: 400 });
        }

        const item = await prisma.keranjang.findFirst({
            where: { id_keranjang: Number(id_keranjang), id_user: (session.user as any).id },
            select: { produk: { select: { stok: true } } },
        });
        if (item && qty > item.produk.stok) {
            return NextResponse.json({ error: `Stok tidak cukup (sisa ${item.produk.stok})` }, { status: 400 });
        }

        // Hanya boleh mengubah isi keranjang milik sendiri
        const result = await prisma.keranjang.updateMany({
            where: { id_keranjang: Number(id_keranjang), id_user: (session.user as any).id },
            data: { jumlah: qty }
        });
        if (result.count === 0) {
            return NextResponse.json({ error: "Item keranjang tidak ditemukan" }, { status: 404 });
        }

        return NextResponse.json({ success: true, id_keranjang: Number(id_keranjang), jumlah: qty });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || !session.user || !(session.user as any).id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const url = new URL(request.url);
        const id_keranjang = url.searchParams.get('id');

        if (!id_keranjang) {
            return NextResponse.json({ error: "Missing id" }, { status: 400 });
        }

        // Hanya boleh menghapus isi keranjang milik sendiri
        await prisma.keranjang.deleteMany({
            where: { id_keranjang: Number(id_keranjang), id_user: (session.user as any).id }
        });

        return NextResponse.json({ success: true });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
