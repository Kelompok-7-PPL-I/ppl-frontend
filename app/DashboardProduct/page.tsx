  "use client";

  import { useState } from "react";
  import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
  import Image from "next/image";
  import Link from "next/link";
  import "./page.css";
  import { createClient } from "@/utils/supabase/client";
  import { useRouter } from "next/navigation";
  import { signOut as nextAuthSignOut } from "next-auth/react";
  import { useSession } from "next-auth/react";
  import { useToast } from "@/app/context/ToastContext";
  import OnboardingAssistant from "@/components/onboarding/OnboardingAssistant";
  import RecommendationShelf from "@/components/recommendations/RecommendationShelf";
  import { useTrackInteraction } from "@/lib/interactions/useTrackInteraction";
  import { formatUkuran } from "@/lib/format-ukuran";
  import { promoInfo } from "@/lib/price-display";
  import AppFooter from "@/components/AppFooter";

  // ─── Types ────────────────────────────────────────────────────────────────────
  interface Product {
    id: number;
    name: string;
    price: number;
    image: string;
    liked: boolean;
    stok: number;
    ukuran: string;
    originalPrice: number | null;
    discountPct: number;
  }

  interface Banner {
    id: number;
    title: string;
    bg: string;
    buttonText?: string; 
    link?: string;       
  }

  // ─── Mock Data ────────────────────────────────────────────────────────────────
  const banners: Banner[] = [
    { 
      id: 0, 
      title: "TEMUKAN\nRESEP BARU", 
      bg: "url('https://i.pinimg.com/1200x/93/5c/63/935c63beb807c40e73966b6043af6f6a.jpg')", 
      buttonText: "Temukan",
      link: "/recipes" 
    },
    { id: 1, title: "PROMO\nPANGAN LOKAL", bg: "#1f6e2b", buttonText: "Lihat Promo", link: "#promo" },
    { id: 2, title: "SAMPAI HARI INI\nSAME DAY & INSTANT", bg: "#329c45" },
  ];

  // ─── Helpers ──────────────────────────────────────────────────────────────────
  const formatRupiah = (n: number) =>
    "Rp " + n.toLocaleString("id-ID").replace(/\./g, ".");

  // ─── Icons ────────────────────────────────────────────────────────────────────
  const SearchIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#888" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
    </svg>
  );
  const CartIcon = () => (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2a8a3a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="21" r="1.5" /><circle cx="20" cy="21" r="1.5" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  );
  const ChefHatIcon = () => (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ff6b00" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 13c-3 0-4-3-4-5a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 2-1 5-4 5" />
      <path d="M6 13h12v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-7Z" />
      <line x1="6" y1="17" x2="18" y2="17" />
    </svg>
  );
  const ProfileIcon = () => (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="#ffcc00" stroke="#ffcc00" strokeWidth="0">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
  const HeartIcon = ({ filled }: { filled: boolean }) => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={filled ? "#e53935" : "none"} stroke={filled ? "#e53935" : "#aaa"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
  const ChevronRight = () => (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );

  // ─── Components ───────────────────────────────────────────────────────────────
function ProductCard({
  product,
  onToggleLike,
  inCart,
  onAddedToCart,
}: {
  product: Product;
  onToggleLike: (id: number) => void;
  inCart: boolean;
  onAddedToCart: (id: number) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const track = useTrackInteraction();
  const [adding, setAdding] = useState(false);
  const habis = product.stok <= 0;
  const detailHref = `/product/${product.id}`;

  // Tambah ke keranjang langsung dari katalog, tanpa harus buka halaman detail
  const handleAddToCart = async () => {
    if (habis || adding) return;
    setAdding(true);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_produk: product.id, quantity: 1 }),
      });
      if (res.ok) {
        track("product", product.id, "cart");
        onAddedToCart(product.id);
        toast.success("Masuk keranjang", product.name);
      } else {
        const err = await res.json().catch(() => null);
        toast.danger(res.status === 401 ? "Silakan login dulu." : err?.error || "Gagal menambahkan ke keranjang.");
      }
    } catch {
      toast.danger("Terjadi kesalahan sistem.");
    } finally {
      setAdding(false);
    }
  };

  const handleBuyNow = () => {
    try {
      sessionStorage.setItem(
        "buyNowItem",
        JSON.stringify({ id: product.id, name: product.name, price: Number(product.price), quantity: 1, image: product.image })
      );
      router.push("/checkout?mode=buy-now");
    } catch (err) {
      console.error(err);
      toast.danger("Terjadi kesalahan sistem.");
    }
  };

  return (
    <div className={`product-card ${habis ? "is-out" : ""}`}>
      <div className="card-image-wrap">
        <Link href={detailHref} aria-label={`Lihat ${product.name}`} className="card-image-link">
          <Image src={product.image} alt={product.name} fill sizes="(max-width: 768px) 100vw, 33vw" style={{ objectFit: "cover" }} className="card-image" />
          {habis && <span className="card-badge-out">Stok habis</span>}
          {!habis && product.discountPct > 0 && <span className="card-badge-promo">-{product.discountPct}%</span>}
        </Link>
        <button className="like-btn" onClick={() => onToggleLike(product.id)} aria-label="Toggle wishlist">
          <HeartIcon filled={product.liked} />
        </button>
      </div>
      <div className="card-body">
        <Link href={detailHref} className="card-name-link">
          <h3 className="card-name">{product.name}</h3>
        </Link>
        {product.originalPrice && <span className="card-price-original">{formatRupiah(product.originalPrice)}</span>}
        <p className={`card-price ${product.originalPrice ? "is-promo" : ""}`}>
          {formatRupiah(product.price)}
          {product.ukuran && <span className="card-unit"> / {product.ukuran}</span>}
        </p>
        <div className="card-actions">
          <button
            className={`btn-detail btn-add-cart ${inCart ? "is-added" : ""}`}
            onClick={handleAddToCart}
            disabled={habis || adding}
          >
            {habis ? "Stok habis" : adding ? "Menambahkan…" : inCart ? "✓ Di keranjang" : "+ Keranjang"}
          </button>
          <button className="btn-buy" onClick={handleBuyNow} disabled={habis}>
            Beli
          </button>
        </div>
      </div>
    </div>
  );
}
    function ProductSkeleton() {
    return (
      <div className="product-card">
        <div className="card-image-wrap skeleton-box" style={{ height: "200px" }}></div>
        <div className="card-body">
          <div className="skeleton-box" style={{ height: "20px", width: "80%", marginBottom: "10px" }}></div>
          <div className="skeleton-box" style={{ height: "15px", width: "40%", marginBottom: "20px" }}></div>
          <div style={{ display: "flex", gap: "10px" }}>
            <div className="skeleton-box" style={{ height: "35px", flex: 1 }}></div>
            <div className="skeleton-box" style={{ height: "35px", flex: 1 }}></div>
          </div>
        </div>
      </div>
    );
  }

  export default function DashboardProduct() {
    const [search, setSearch] = useState("");
    const [activeBanner, setActiveBanner] = useState(0);
    const supabase = createClient();
    const router = useRouter();
    const queryClient = useQueryClient();
    const { data: session, status } = useSession();
    const { toast } = useToast();
    const track = useTrackInteraction();

    // Produk yang sudah ada di keranjang (untuk badge ikon keranjang & status tombol di kartu)
    const { data: cartIds = [] } = useQuery<number[]>({
      queryKey: ["cartIds", session?.user?.email],
      queryFn: async () => {
        const res = await fetch("/api/cart");
        if (!res.ok) return [];
        const items = await res.json();
        return Array.isArray(items) ? items.map((i: { id_produk: number }) => i.id_produk) : [];
      },
      enabled: status === "authenticated",
    });
    const handleAddedToCart = (id: number) =>
      queryClient.setQueryData<number[]>(["cartIds", session?.user?.email], (old = []) =>
        old.includes(id) ? old : [...old, id]
      );

    // 1. Ambil ID User dari tabel 'pengguna' berdasarkan email session NextAuth
    const { data: userData } = useQuery({
      queryKey: ["currentUser", session?.user?.email],
      queryFn: async () => {
        if (!session?.user?.email) return null;
        const { data, error } = await supabase
          .from("pengguna")
          .select("id")
          .eq("email", session.user.email)
          .single();
        if (error) return null;
        return data;
      },
      enabled: !!session?.user?.email,
    });

    const userId = userData?.id;

    // 2. Query Produk & Status Favorit
    const { data: products = [], isLoading, isError } = useQuery<Product[]>({
      queryKey: ["products", userId],
      queryFn: async () => {
        // Ambil semua produk
        const { data: productsData, error: prodError } = await supabase.from("produk").select("*");
        if (prodError) throw prodError;

        let favoriteIds: number[] = [];
        if (userId) {
          // Ambil daftar id_produk yang sudah difavoritkan user ini
          const { data: favData } = await supabase
            .from("favorit_produk")
            .select("id_produk")
            .eq("id_user", userId);
          favoriteIds = favData?.map(f => f.id_produk) || [];
        }

        return productsData.map((item: any) => ({
          id: item.id_produk,
          name: item.nama_produk,
          price: promoInfo(item).price,
          originalPrice: promoInfo(item).original,
          discountPct: promoInfo(item).discountPct,
          image: item.gambar_url,
          liked: favoriteIds.includes(item.id_produk),
          stok: Number(item.stok) || 0,
          ukuran: formatUkuran(item.satuan_produk, item.unit_nama),
        }));
      },
      // Re-fetch otomatis saat userId berhasil didapat
      enabled: status !== "loading", 
    });

    // 3. Mutation untuk Toggle Like (Insert/Delete)
    const toggleLikeMutation = useMutation({
      mutationFn: async ({ productId, isLiked }: { productId: number; isLiked: boolean }) => {
        if (!userId) throw new Error("Harus login");

        if (isLiked) {
          // Jika sudah liked, maka hapus (Unfavorite)
          const { error } = await supabase
            .from("favorit_produk")
            .delete()
            .eq("id_user", userId)
            .eq("id_produk", productId);
          if (error) throw error;
        } else {
          // Jika belum liked, maka tambah (Favorite)
          const { error } = await supabase
            .from("favorit_produk")
            .insert([{ id_user: userId, id_produk: productId }]);
          if (error) throw error;
          track("product", productId, "favorite");
        }
      },
      // Optimistic Update: Hati langsung merah/putih tanpa nunggu loading database
      onMutate: async ({ productId }) => {
        await queryClient.cancelQueries({ queryKey: ["products", userId] });
        const prev = queryClient.getQueryData(["products", userId]);

        queryClient.setQueryData(["products", userId], (old: any) =>
          old ? old.map((p: any) => (p.id === productId ? { ...p, liked: !p.liked } : p)) : []
        );

        return { prev };
      },
      onError: (_, __, ctx) => {
        queryClient.setQueryData(["products", userId], ctx?.prev);
        toast.danger("Gagal memperbarui favorit.");
      },
      onSettled: () => {
        queryClient.invalidateQueries({ queryKey: ["products", userId] });
      },
    });

    const handleToggleLike = (id: number) => {
      const prod = products.find(p => p.id === id);
      if (prod) toggleLikeMutation.mutate({ productId: id, isLiked: prod.liked });
    };

    const handleLogout = async () => {
      // Log out dari Supabase
      await supabase.auth.signOut();
      // Log out dari NextAuth (tanpa paksa reload biar router yang handle)
      await nextAuthSignOut({ redirect: false });
      
      router.push("/auth");
      router.refresh();
    };

    // Banner promo hanya muncul kalau memang ada produk promo
    const shownBanners = products.some((p) => p.originalPrice) ? banners : banners.filter((b) => b.id !== 1);
    const safeBanner = activeBanner % shownBanners.length;
    const nextBanner = () => setActiveBanner((i) => (i + 1) % shownBanners.length);
    const filtered = products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

    return (
      <div className="dashboard-root">
        <nav className="navbar">
          <Link href="/DashboardProduct" className="nav-logo" aria-label="Beranda Panganesia">
            <Image src="/images/logo.png" alt="Logo" width={48} height={48} style={{ borderRadius: "50%", objectFit: "contain" }} />
          </Link>
          <div className="search-wrap">
            <input type="text" className="search-input" placeholder="Cari Produk..." value={search} onChange={(e) => setSearch(e.target.value)} />
            {search ? (
              <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Hapus pencarian">×</button>
            ) : (
              <span className="search-icon-wrap"><SearchIcon /></span>
            )}
          </div>
          <div className="nav-actions">
            <Link href="/recipes" className="nav-link">
              <ChefHatIcon />
              <span className="nav-link-label">Resep</span>
            </Link>
            <Link href="/cart" className="nav-link nav-cart">
              <CartIcon />
              {cartIds.length > 0 && <span className="nav-cart-badge">{cartIds.length}</span>}
              <span className="nav-link-label">Keranjang</span>
            </Link>
            <div className="profile-dropdown-container">
              <div className="nav-link profile-trigger"><ProfileIcon /><span className="nav-link-label">Profil</span></div>
              <div className="dropdown-menu">
                <Link href="/profile" className="dropdown-item">Profil Saya</Link>
                <button onClick={handleLogout} className="dropdown-item">Keluar</button>
              </div>
            </div>
          </div>
        </nav>

        <section className="hero-text">
          <h1 className="welcome-title">SELAMAT DATANG!</h1>
          <p className="welcome-sub">Temukan Produk Pangan Terbaik Untukmu</p>
        </section>

        <section className="banner-section">
          <div className="banner-card" style={{ background: shownBanners[safeBanner].bg.startsWith('url') ? `${shownBanners[safeBanner].bg} center/cover no-repeat` : shownBanners[safeBanner].bg }}>
            <div className="banner-content" key={safeBanner}>
              {/* Ganti baris judul banner lama dengan struktur yang lebih bersih ini */}
              <h2 className="banner-title">
                {shownBanners[safeBanner].title.split('\n').map((line: string, index: number) => (
                  <span key={index} className="banner-title-line">
                    {line}
                  </span>
                ))}
              </h2>
              {shownBanners[safeBanner].buttonText && (
                <Link href={shownBanners[safeBanner].link || "#"}><button className="banner-cta-button">{shownBanners[safeBanner].buttonText}</button></Link>
              )}
            </div>
            <button className="banner-arrow banner-arrow-right" onClick={nextBanner}><ChevronRight /></button>
          <div className="banner-dots">
            {shownBanners.map((_, index) => (
              <button
                key={index}
                className={`banner-dot ${index === safeBanner ? 'dot-active' : ''}`}
                onClick={() => setActiveBanner(index)} // Agar titik bisa diklik
                aria-label={`Go to slide ${index + 1}`}
              />
            ))}
          </div>
          </div>
        </section>

        {/* Rekomendasi personal; disembunyikan saat user sedang mencari produk */}
        {!search && (
          <div className="reco-section">
            <RecommendationShelf page="dashboard" />
          </div>
        )}

        {!search && products.some((p) => p.originalPrice) && (
          <section className="products-section promo-section" id="promo">
            <h2 className="section-title">🔥 Lagi promo</h2>
            <div className="products-grid">
              {products.filter((p) => p.originalPrice).map((product) => (
                <ProductCard
                  key={`promo-${product.id}`}
                  product={product}
                  onToggleLike={handleToggleLike}
                  inCart={cartIds.includes(product.id)}
                  onAddedToCart={handleAddedToCart}
                />
              ))}
            </div>
          </section>
        )}

        <section className="products-section">
          {!search && <h2 className="section-title">Semua produk</h2>}
          {isLoading ? (
            <div className="products-grid">
            {[...Array(6)].map((_, i) => (
              <ProductSkeleton key={i} />
            ))}
          </div>
          ) : isError ? (
            <p>Terjadi kesalahan saat memuat data.</p>
          ) : (
            filtered.length === 0 ? (
              <p className="empty-search">Produk &quot;{search}&quot; tidak ditemukan.</p>
            ) : (
            <div className="products-grid">
              {filtered.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onToggleLike={handleToggleLike}
                  inCart={cartIds.includes(product.id)}
                  onAddedToCart={handleAddedToCart}
                />
              ))}
            </div>
            )
          )}
        </section>

        <AppFooter />
        <OnboardingAssistant />
      </div>
    );
  }