import Link from "next/link";
import Image from "next/image";
import "./AppFooter.css";

/** Footer untuk halaman setelah login (dashboard, resep). */
export default function AppFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="app-footer">
      <div className="app-footer-inner">
        <div className="app-footer-brand">
          <Link href="/DashboardProduct" className="app-footer-logo" aria-label="Beranda Panganesia">
            <Image src="/images/logo.png" alt="Panganesia" width={44} height={44} />
            <span>Panganesia</span>
          </Link>
          <p>Belanja pangan lokal, temukan resepnya, dukung petani nusantara.</p>
        </div>

        <nav className="app-footer-col" aria-label="Belanja">
          <h4>Belanja</h4>
          <Link href="/DashboardProduct">Semua produk</Link>
          <Link href="/DashboardProduct#promo">Promo</Link>
          <Link href="/recipes">Resep</Link>
          <Link href="/cart">Keranjang</Link>
        </nav>

        <nav className="app-footer-col" aria-label="Akun">
          <h4>Akun</h4>
          <Link href="/profile">Profil saya</Link>
          <Link href="/profile/orders">Pesanan saya</Link>
          <Link href="/profile/favorites/products">Produk favorit</Link>
          <Link href="/profile/preferences">Preferensi makanan</Link>
        </nav>

        <div className="app-footer-col">
          <h4>Layanan</h4>
          <span>Pengiriman: JNE, J&amp;T, Same Day, Instant</span>
          <span>Pembayaran aman via Midtrans</span>
        </div>
      </div>
      <div className="app-footer-bottom">© {year} Panganesia • Kelompok 7 PPL</div>
    </footer>
  );
}
