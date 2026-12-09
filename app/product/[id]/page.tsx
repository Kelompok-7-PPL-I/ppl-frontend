"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useParams } from "next/navigation";
import { useToast } from "@/app/context/ToastContext";
import Link from "next/link";
import { useTrackInteraction } from "@/lib/interactions/useTrackInteraction";
import TrackView from "@/lib/interactions/TrackView";
import "./page.css";
import { formatUkuran } from "@/lib/format-ukuran";
import { promoInfo } from "@/lib/price-display";

const formatRupiah = (n: number) =>
  "Rp " + n.toLocaleString("id-ID").replace(/\./g, ".");

export default function DetailProduct() {
  const router = useRouter();
  const params = useParams();
  const id = params.id;
  const { toast } = useToast(); 
  const track = useTrackInteraction();
  console.log(id);

  const [product, setProduct] = useState<any>(null);
  const [reviews, setReviews] = useState<any[]>([]);

  useEffect(() => {
    const fetchProductAndReviews = async () => {
      const { data: productData, error: productError } = await supabase
        .from("produk")
        .select("*")
        .eq("id_produk", id)
        .single();

    if (productData) {
      setProduct({
        id: productData.id_produk,
        name: productData.nama_produk,
        price: promoInfo(productData).price,
        originalPrice: promoInfo(productData).original,
        discountPct: promoInfo(productData).discountPct,
        images: productData.gambar_url ? [productData.gambar_url] : [],
        desc: productData.deskripsi,
        satuan: productData.satuan_produk,
        stok: Number(productData.stok) || 0,
        unit: productData.unit_nama,
      });
    }

    if (productError) {
      console.error(productError);
    }

    const { data: reviewData, error: reviewError } = await supabase
      .from("ulasan")
      .select(`
        id_ulasan,
        rating,
        komentar,
        tanggal_ulasan,
        is_anonim,
        pengguna ( nama )
      `)
      .eq("id_produk", id)
      .order("tanggal_ulasan", { ascending: false });

    if (reviewData) {
      setReviews(reviewData);
    }
  };

  if (id) fetchProductAndReviews();
}, [id]);

  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [addedToCart, setAddedToCart] = useState(false);
  const [startIndex, setStartIndex] = useState(0);

  const images = product?.images ?? [];
  const visibleThumbs = images.slice(0, 3);
  const extraCount = images.length - 3;

  // Ukuran/berat diambil dari kolom satuan_produk + unit_nama, bukan di-parse dari deskripsi
  const unitText = formatUkuran(product?.satuan, product?.unit);

  const handleDecrease = () => setQuantity((q) => Math.max(1, q - 1));
  const stok = product?.stok ?? 0;
  const habis = !!product && stok <= 0;
  const handleIncrease = () => setQuantity((q) => Math.min(q + 1, Math.max(1, stok)));

  const handleNext = () => {
    if (activeImage < images.length - 1) {
      const newIndex = activeImage + 1;
      setActiveImage(newIndex);

      // geser thumbnail kalau keluar range
      if (newIndex >= startIndex + 3) {
        setStartIndex((prev) => prev + 1);
      }
    }
  };

  const handlePrev = () => {
    if (activeImage > 0) {
      const newIndex = activeImage - 1;
      setActiveImage(newIndex);

      if (newIndex < startIndex) {
        setStartIndex((prev) => prev - 1);
      }
    }
  };

  const handleAddToCart = async () => {
    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_produk: product.id, quantity })
      });
      if (res.ok) {
        track("product", product.id, "cart");
        setAddedToCart(true);
        // Status "sudah ditambahkan" tetap terlihat supaya pembeli tidak menekan berkali-kali
        toast.success("Masuk keranjang", `${quantity} × ${product.name}`);
      } else {
        const err = await res.json().catch(() => null);
        toast.danger(
          res.status === 401
            ? "Silakan login dulu untuk menambahkan ke keranjang."
            : err?.error || "Gagal menambahkan ke keranjang."
        );
      }
    } catch (err) {
      console.error(err);
      toast.danger("Terjadi kesalahan sistem.");
    }
  };

  const handleBuyNow = () => {
  sessionStorage.setItem(
    "buyNowItem",
    JSON.stringify({
      id: product.id_produk,
      name: product.nama_produk,
      price: Number(product.harga),
      quantity: quantity || 1,
      image: product.gambar_url,
    })
  );

  router.push("/checkout?mode=buy-now");
};
  
if (!product) {
  return (
    <div className="detail-root">
      <TrackView type="product" id={Number(id)} />
      <header className="detail-header skeleton-header">
        <div className="skeleton skeleton-logo"></div>
      </header>
      <main className="detail-main">
        <section className="gallery-section">
          <div className="main-image-wrap skeleton"></div>
          <div className="thumbnails-row">
            <div className="thumb-btn skeleton"></div>
            <div className="thumb-btn skeleton"></div>
            <div className="thumb-btn skeleton"></div>
          </div>
        </section>
        <section className="info-section">
          <div className="skeleton skeleton-title"></div>
          <div className="skeleton skeleton-price"></div>
          <div className="skeleton skeleton-desc"></div>
          <div className="skeleton skeleton-desc"></div>
          <div className="skeleton skeleton-button"></div>
        </section>
      </main>
    </div>
  );
}

  return (
    <div className="detail-root">
      <TrackView type="product" id={Number(id)} />
      {/* Header */}
      <header className="detail-header">
        <Link href="/DashboardProduct" className="logo-wrap" aria-label="Beranda Panganesia">
          <Image
            src="/images/logo.png"
            alt="Logo"
            width={52}
            height={52}
            className="logo-img"
            priority
          />
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <button className="btn-kembali-produk" onClick={() => router.back()}>
            ← Kembali
          </button>
          <Link href="/cart" aria-label="Keranjang" title="Lihat keranjang" style={{ display: "flex", color: "#2a8a3a" }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="detail-main">
        {/* Left: Image Gallery */}
        <section className="gallery-section">
          <div className="main-image-wrap">
            <button className="arrow left" onClick={handlePrev}>
              {"<"}
            </button>

            {product.images.length > 0 ? (
              <Image
                src={product.images[activeImage]}
                alt={product.name}
                fill
                className="main-image"
                style={{ objectFit: "cover" }}
                priority
              />
            ) : (
              <div className="no-image">No Image</div>
            )}

            <button className="arrow right" onClick={handleNext}>
              {">"}
            </button>
          </div>

          <div className="thumbnails-row">
            {visibleThumbs.map((src: string, i: number) => (
              <button
                key={i}
                className={`thumb-btn ${activeImage === i ? "thumb-active" : ""}`}
                onClick={() => setActiveImage(i)}
              >
                <Image
                  src={src}
                  alt={`Thumbnail ${i + 1}`}
                  fill
                  className="thumb-img"
                />
              </button>
            ))}

            {extraCount > 0 && (
              <div className="thumb-extra">
                +{extraCount}
              </div>
            )}
          </div>
        </section>

        {/* Right: Product Info */}
        <section className="info-section">
          <h1 className="product-name">{product.name}</h1>
          <p className="product-price" style={product.originalPrice ? { color: "#e5484d" } : undefined}>
            {formatRupiah(product.price)}
            {product.originalPrice && (
              <>
                <span style={{ fontSize: "0.55em", color: "#aaa", textDecoration: "line-through", marginLeft: 10, fontWeight: 500 }}>
                  {formatRupiah(product.originalPrice)}
                </span>
                <span style={{ fontSize: "0.45em", background: "#e5484d", color: "#fff", borderRadius: 8, padding: "2px 8px", marginLeft: 8, verticalAlign: "middle" }}>
                  -{product.discountPct}%
                </span>
              </>
            )}
          </p>

          <div className="description-box">
            <p className="description-text">
              {product.desc}
            </p>
          </div>

          {/* Action Row - Komposisi Baru yang Lebih Balance */}
          <div className="action-row">
            <div className="qty-wrapper">
              <div className="qty-control">
                <button className="qty-btn" onClick={handleDecrease}>
                  −
                </button>
                <span className="qty-value">{quantity}</span>
                <button className="qty-btn" onClick={handleIncrease}>
                  +
                </button>
              </div>
              {unitText && (
                <span className="weight-unit">
                  ({unitText})
                </span>
              )}
            </div>

            <button
              className={`add-cart-btn ${addedToCart ? "added" : ""}`}
              onClick={handleAddToCart}
              disabled={habis}
            >
              {habis ? "Stok habis" : addedToCart ? "✓ Ada di keranjang • tambah lagi" : "Tambah ke Keranjang"}
            </button>
          </div>
          <p className="stock-info" style={{ fontSize: 13, color: habis ? "#e5484d" : stok <= 10 ? "#d97706" : "#777", margin: "6px 0 10px" }}>
            {habis ? "Stok habis" : stok <= 10 ? `Stok tinggal ${stok}` : `Stok: ${stok}`}
          </p>
          <button
            className="buy-now-btn"
            disabled={habis}
            onClick={() => {
              try {
                sessionStorage.setItem(
                  "buyNowItem",
                  JSON.stringify({
                    id: product.id,
                    name: product.name,
                    price: Number(product.price),
                    quantity: quantity,
                    image: product.image,
                  })
                );

                router.push("/checkout?mode=buy-now");
              } catch (err) {
                console.error(err);
                toast.danger("Terjadi kesalahan sistem.");
              }
            }}
          >
            Beli Sekarang
          </button>
        </section>
      </main>

      {/* Reviews Section */}
      <section className="reviews-section" >
        <h2 className="reviews-title">
          Ulasan Produk
        </h2>
        {reviews.length > 0 ? (
          <div className="reviews-list">
            {reviews.map((r: any) => (
              <div key={r.id_ulasan} className="review-item">
                <div className="review-header">
                  <strong className="review-user">
                    {r.pengguna?.nama || 'Pengguna Tanpa Nama'}
                  </strong>
                  <span className="review-date">
                    {new Date(r.tanggal_ulasan).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                </div>
                <div className="review-stars">
                  {'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}
                </div>
                <p className="review-comment">
                  {r.komentar || <span style={{ fontStyle: 'italic', color: '#999' }}>Tidak ada komentar tulisan.</span>}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="review-empty">
            <p className="review-empty-text">Belum ada ulasan untuk produk ini. Jadilah yang pertama memberikan ulasan!</p>
          </div>
        )}
      </section>
    </div>
  );
}