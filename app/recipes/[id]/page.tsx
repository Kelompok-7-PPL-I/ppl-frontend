import Image from "next/image";
import Link from "next/link";
import IngredientChecklist from "./IngredientChecklist";
import ShareRecipeButton from "./ShareRecipeButton";
import { Plus_Jakarta_Sans } from "next/font/google";
import { createClient } from '@/utils/supabase/client';
import BackButton from "./BackButton";
import RecipeProducts from "./RecipeProducts";
import TrackView from "@/lib/interactions/TrackView";
import "./page.css";

// Konfigurasi Font Plus Jakarta Sans
const plusJakartaSans = Plus_Jakarta_Sans({ 
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"]
});

// 1. Ubah tipe params menjadi Promise dan tambahkan 'async' di depan function
export default async function RecipeDetail({ params }: { params: Promise<{ id: string }> }) {
  
  // 2. Gunakan 'await' untuk membuka nilai dari params
  const resolvedParams = await params;
  const supabase = await createClient();

  // 1. Fetch data dari Supabase berdasarkan id_recipe
  const { data: recipe, error } = await supabase
    .from('resep')
    .select('*')
    .eq('id_resep', resolvedParams.id)
    .single();

  // Handling jika resep tidak ditemukan atau error
  if (error || !recipe) {
    return (
      <div
        className={`not-found ${plusJakartaSans.className}`}
        style={{ minHeight: "70vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, textAlign: "center", color: "#1a1a1a" }}
      >
        <div style={{ fontSize: 48 }}>🍲</div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: "#062F24" }}>Resep tidak ditemukan</h2>
        <p style={{ color: "#666", maxWidth: 360 }}>Resep ini mungkin sudah dihapus atau tautannya salah.</p>
        <Link href="/recipes" style={{ background: "#062F24", color: "#fff", padding: "10px 18px", borderRadius: 12, fontWeight: 600, textDecoration: "none" }}>
          Kembali ke Daftar Resep
        </Link>
      </div>
    );
  }

  // Ambil produk-produk terkait dari tabel resep_bahan_produk beserta takarannya
  const { data: recipeProductsData, error: recipeProductsError } = await supabase
    .from('resep_bahan_produk')
    .select(`
      takaran_resep,
      produk (
        id_produk,
        nama_produk,
        deskripsi,
        harga,
        harga_promo,
        stok,
        gambar_url,
        is_promo,
        satuan_produk,
        unit_nama
      )
    `)
    .eq('id_resep', resolvedParams.id);

  const relatedProducts = recipeProductsData
    ? recipeProductsData.map((rp: any) => {
        if (!rp.produk) return null;
        return {
          ...rp.produk,
          takaran_resep: rp.takaran_resep
        };
      }).filter(Boolean)
    : [];

  // Olah data bahan-bahan
  const ingredientsArray = recipe.bahan_bahan ? recipe.bahan_bahan.split(',') : [];

  // Olah langkah
  const stepsArray = recipe.langkah_masak ? recipe.langkah_masak.split(/\\n|\n/) : [];

  // Olah data Informasi Gizi untuk section baru
  const nutritionItems = recipe.informasi_gizi ? recipe.informasi_gizi.split(',') : [];

  // Ambil tag utama dari gizi (untuk pill di atas)
  const mainNutritionTag = nutritionItems.length > 0 ? nutritionItems[0].split(':')[0].trim() : "";

  return (
    <main className={`recipe-detail-page ${plusJakartaSans.className}`}>
      <TrackView type="recipe" id={recipe.id_resep} />
      {/* HEADER */}
      <header className="detail-header">
        <BackButton />
        <Link href="/DashboardProduct" className="logo-wrapper" aria-label="Beranda Panganesia">
          <Image 
            src="/images/logo.png" 
            alt="Logo" 
            width={40} 
            height={40} 
            className="logo-img"
          />
        </Link>
      </header>

      {/* HERO IMAGE */}
      <section className="hero-image-wrapper">
        {/* Menggunakan img standar agar aman dari domain remote Next.js */}
        <img
          src={recipe.gambar_url || "/images/placeholder.jpg"}
          alt={recipe.judul_resep}
          className="hero-image"
          style={{ objectFit: "cover", width: "100%", height: "100%" }}
        />
      </section>

      {/* META INFO (Time & Tags) */}
      <section className="meta-info">
        <div className="meta-pill time-pill">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="clock-icon">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
          {recipe.waktu_masak} min
        </div>

        <div className="meta-pill tag-pill">
          {recipe.kategori_jenis}
        </div>

        {mainNutritionTag && (
           <div className="meta-pill tag-pill">
             {mainNutritionTag}
           </div>
        )}

        <ShareRecipeButton title={recipe.judul_resep} />

      </section>

      {/* TITLE & DESCRIPTION */}
      <section className="title-section">
        <h1 className="recipe-title">RESEP: {recipe.judul_resep?.toUpperCase()}</h1>
        <p className="recipe-description">{recipe.deskripsi_singkat}</p>
      </section>

      {/* NEW SECTION: INFORMASI GIZI LENGKAP */}
      <section className="content-section nutrition-section">
        <div className="section-header">
          <div className="line-divider"></div>
          <h2>INFORMASI GIZI</h2>
        </div>
        <div className="nutrition-grid">
          {nutritionItems.map((item: string, index: number) => (
            <div key={index} className="nutrition-card">
              <span className="nutrition-text">{item.trim()}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ALAT & BAHAN */}
      <section className="content-section">
        <div className="section-header">
          <div className="line-divider"></div>
          <h2>ALAT & BAHAN</h2>
        </div>
        <IngredientChecklist items={ingredientsArray} />
      </section>

      {/* LANGKAH PEMBUATAN */}
      <section className="content-section">
        <div className="section-header">
          <div className="line-divider"></div>
          <h2>LANGKAH PEMBUATAN</h2>
        </div>
        
        <div className="steps-container">
          {stepsArray.map((step: string, index: number) => {
            // Kita skip jika ada baris kosong (misal user ga sengaja enter 2 kali di DB)
            if (!step.trim()) return null; 

            return (
              <p key={index} className="steps-text">
                {step.trim()}
              </p>
            );
          })}
        </div>
      </section>

      {/* NEW SECTION: BAHAN-BAHAN TERKAIT UNTUK DIBELI */}
      <RecipeProducts products={relatedProducts} />
    </main>
  );
}