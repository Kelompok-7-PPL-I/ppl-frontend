"use client";

import Link from "next/link";
import { useState, useEffect, useCallback } from "react";
import "./page.css";
import { createClient } from '@/utils/supabase/client';
import { useToast } from "@/app/context/ToastContext";
import NotificationBell from "@/app/admin/components/NotificationBell";
import { LOW_STOCK_THRESHOLD } from "@/lib/stock-config";
import { formatUkuran } from "@/lib/format-ukuran";

// ── Types ────────────────────────────────────────────────────────────────────
interface Product {
  id: number;
  idProd: string;
  nama: string;
  harga: number;
  stok: number;
  deskripsi: string;
  gambar: string;
  isPromo: boolean;
  dibuatPada: string;
  kelompok: number | null;
  wilayah: number | null;
  satuan: number | null;
  unit: string;
  hargaPromo: number | null;
}

// Pilihan satuan untuk kolom unit_nama (ukuran/berat per 1 produk)
// gr & ml jadi satuan dasar (1 kg ditulis 1000 gr) supaya cocok dengan takaran resep yang dalam gram
const UNIT_OPTIONS = ["gr", "ml", "pcs", "butir", "buah", "sisir", "ikat", "pack"];
const fmtUkuran = (satuan: number | null, unit: string) => formatUkuran(satuan, unit);

interface CatalogOptions {
  kelompok: { id: number; nama: string }[];
  wilayah: { id: number; nama: string }[];
}

interface Ulasan {
  id: number;
  id_user: string;
  id_produk: number;
  rating: number;
  komentar: string;
  dibuat_pada: string;
  nama_user?: string;
}

type ModalMode = "add" | "edit" | null;
const PER_PAGE = 10;

// ── Icons ────────────────────────────────────────────────────────────────────
const SearchIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
  </svg>
);
const EditIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);
const DeleteIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
);
const CloseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);
const StarIcon = ({ filled }: { filled: boolean }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill={filled ? "#f5c800" : "none"} stroke={filled ? "#f5c800" : "#ccc"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);
const ReviewIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);
const FileIcon = () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="17 8 12 3 7 8"/>
    <line x1="12" y1="3" x2="12" y2="15"/>
  </svg>
);

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmtRupiah = (n: number) => "Rp" + n.toLocaleString("id-ID").replace(/,/g, ".");
const fmtDate = (iso: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
};
const renderStars = (rating: number) =>
  Array.from({ length: 5 }, (_, i) => <StarIcon key={i} filled={i < Math.round(rating)} />);

// ── Component ─────────────────────────────────────────────────────────────────
export default function AdminProductsPage() {
  const supabase = createClient();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [stockFilter, setStockFilter] = useState<"all" | "menipis" | "low" | "medium" | "high">("all");

  // Link dari notifikasi stok menipis: /admin/products?stok=menipis
  // Link dari notifikasi bisa juga membawa ?q=<nama produk>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("stok") === "menipis") setStockFilter("menipis");
    const q = params.get("q");
    if (q) setSearch(q);
  }, []);

  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [editTarget, setEditTarget] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // Ulasan modal
  const [ulasanTarget, setUlasanTarget] = useState<Product | null>(null);
  const [ulasanList, setUlasanList] = useState<Ulasan[]>([]);
  const [ulasanLoading, setUlasanLoading] = useState(false);
  const { toast } = useToast();

  const [form, setForm] = useState({
    nama: "",
    harga: "",
    stok: "",
    deskripsi: "",
    kelompok: "",
    wilayah: "",
    satuan: "",
    unit: "gr",
    isPromo: false,
    hargaPromo: "",
  });
  // Kelompok bahan & asal wilayah dipakai engine rekomendasi
  const [catalogOptions, setCatalogOptions] = useState<CatalogOptions>({ kelompok: [], wilayah: [] });

  useEffect(() => {
    fetch("/api/admin/catalog-options")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setCatalogOptions(data))
      .catch(() => {});
  }, []);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── Fetch Products ─────────────────────────────────────────────────────────
  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/products?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal ambil data dari API");
      const data = await res.json();
      const mapped: Product[] = data.map((p: any) => ({
        id: p.id_produk,
        idProd: String(p.id_produk),
        nama: p.nama_produk,
        harga: Number(p.harga),
        stok: Number(p.stok),
        deskripsi: p.deskripsi || "",
        gambar: p.gambar_url || "/images/corn-1.jpg",
        dibuatPada: p.dibuat_pada || "",
        kelompok: p.kelompok_bahan_pangan ?? null,
        wilayah: p.id_wilayah ?? null,
        satuan: p.satuan_produk != null ? Number(p.satuan_produk) : null,
        unit: p.unit_nama || "gr",
        isPromo: !!p.is_promo && p.harga_promo != null,
        hargaPromo: p.harga_promo != null ? Number(p.harga_promo) : null,
      }));
      setProducts(mapped);
    } catch (err) {
      console.error("Gagal memuat produk:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  // Stok dipotong di server saat pesanan lunas (lihat lib/stock.ts), tidak perlu sync dari sini.

  // ── Fetch Ulasan ──────────────────────────────────────────────────────────
  // FIX: column is `tanggal_ulasan` (timestamptz) not `dibuat_pada`
  const fetchUlasan = async (produk: Product) => {
    setUlasanTarget(produk);
    setUlasanList([]);
    setUlasanLoading(true);
    try {
      const { data, error } = await supabase
        .from("ulasan")
        .select("*, pengguna(nama)")
        .eq("id_produk", produk.id)
        .order("tanggal_ulasan", { ascending: false }); // FIX: was "dibuat_pada"

      if (error) throw error;

      const mapped: Ulasan[] = (data || []).map((u: any) => ({
        id: u.id_ulasan ?? u.id,
        id_user: u.id_user,
        id_produk: u.id_produk,
        rating: u.rating,
        komentar: u.komentar || "",
        dibuat_pada: u.tanggal_ulasan || "", // FIX: was u.dibuat_pada
        nama_user: u.pengguna?.nama || u.id_user,
      }));
      setUlasanList(mapped);
    } catch (err) {
      console.error("Gagal memuat ulasan:", err);
    } finally {
      setUlasanLoading(false);
    }
  };

  // ── Upload Gambar ─────────────────────────────────────────────────────────
  const uploadImage = async (file: File): Promise<string> => {
    const fileExt = file.name.split(".").pop();
    const fileName = `${Date.now()}.${fileExt}`;
    const filePath = `products/${fileName}`;
    const { error: uploadError } = await supabase.storage.from("panganesia").upload(filePath, file);
    if (uploadError) throw uploadError;
    const { data } = supabase.storage.from("panganesia").getPublicUrl(filePath);
    return data.publicUrl;
  };

  // ── Close Modal ───────────────────────────────────────────────────────────
  const closeModal = () => {
    setModalMode(null);
    setEditTarget(null);
    setSelectedFile(null);
  };

  // ── Submit (Add & Edit) ───────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!form.nama.trim()) return toast.warning("Nama produk wajib diisi");
    if (!form.harga || isNaN(Number(form.harga))) return toast.warning("Harga harus berupa angka");
    if (!form.stok || isNaN(Number(form.stok))) return toast.warning("Stok harus berupa angka");
    if (form.isPromo) {
      const hp = Number(form.hargaPromo);
      if (!form.hargaPromo || isNaN(hp) || hp <= 0) return toast.warning("Isi harga promo");
      if (hp >= Number(form.harga)) return toast.warning("Harga promo harus lebih murah dari harga normal");
    }
    if (form.satuan && (!Number.isInteger(Number(form.satuan)) || Number(form.satuan) <= 0))
      return toast.warning("Ukuran/berat harus berupa bilangan bulat lebih dari 0 (mis. 500 gr, bukan 0.5 kg)");

    setIsSubmitting(true);
    try {
      let gambar = modalMode === "edit" ? editTarget?.gambar : "/images/corn-1.jpg";
      if (selectedFile) gambar = await uploadImage(selectedFile);

      const method = modalMode === "add" ? "POST" : "PUT";

      const payload: Record<string, any> = {
        nama: form.nama,
        harga: Number(form.harga),
        stok: Number(form.stok),
        deskripsi: form.deskripsi,
        gambar: gambar,
        kelompok: form.kelompok || null,
        wilayah: form.wilayah || null,
        satuan_produk: form.satuan ? Number(form.satuan) : null,
        unit_nama: form.unit || "gr",
        is_promo: form.isPromo,
        harga_promo: form.isPromo ? Number(form.hargaPromo) : null,
      };

      if (modalMode === "edit" && editTarget) {
        payload.id = editTarget.id;
        payload.id_produk = editTarget.id;
      }

      const res = await fetch("/api/products", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: "Unknown error" }));
        throw new Error(errorData.error || "Gagal menyimpan ke database");
      }

      await fetchProducts();
      toast.success(modalMode === "add" ? "Produk berhasil ditambahkan!" : "Produk berhasil diperbarui!");
      closeModal();
    } catch (err: any) {
      toast.danger(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Delete ────────────────────────────────────────────────────────────────
  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/products?id=${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus");
      await fetchProducts();
      toast.success(`${deleteTarget.nama} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err: any) {
      toast.danger(err.message);
    }
  };

  // ── Filter & Pagination ───────────────────────────────────────────────────
  const filtered = products.filter((p) => {
    const matchSearch =
      p.nama.toLowerCase().includes(search.toLowerCase()) ||
      p.idProd.includes(search);
    let matchStock = true;
    if (stockFilter === "menipis") matchStock = p.stok <= LOW_STOCK_THRESHOLD;
    else if (stockFilter === "low") matchStock = p.stok <= 50;
    else if (stockFilter === "medium") matchStock = p.stok > 50 && p.stok <= 200;
    else if (stockFilter === "high") matchStock = p.stok > 200;
    return matchSearch && matchStock;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const getPageNumbers = (): (number | "...")[] => {
    const pages: (number | "...")[] = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push("...");
      const start = Math.max(2, safePage - 1);
      const end = Math.min(totalPages - 1, safePage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (safePage < totalPages - 2) pages.push("...");
      pages.push(totalPages);
    }
    return pages;
  };

  const startItem = (safePage - 1) * PER_PAGE + 1;
  const endItem = Math.min(safePage * PER_PAGE, filtered.length);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      {/* TOPBAR */}
      <div className="topbar">
        <div className="topbar-search-wrap">
          <span className="topbar-search-icon"><SearchIcon /></span>
          <input
            type="text"
            placeholder="Search"
            className="topbar-search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
          />
        </div>
        <NotificationBell />
      </div>

      {/* PAGE BODY */}
      <div className="products-page">

        {/* Header */}
        <div className="products-header">
          <div className="products-header-left">
            <h1>Produk</h1>
            <p>Kelola semua produk Panganesia (Prisma Engine)</p>
          </div>
          <div className="products-header-right">
            <button
              className="btn-tambah"
              onClick={() => {
                setForm({ nama: "", harga: "", stok: "", deskripsi: "", kelompok: "", wilayah: "", satuan: "", unit: "gr", isPromo: false, hargaPromo: "" });
                setSelectedFile(null);
                setModalMode("add");
              }}
            >+ Tambah Produk</button>
            <select
              className="select-filter"
              value={stockFilter}
              onChange={(e) => { setStockFilter(e.target.value as any); setCurrentPage(1); }}
            >
              <option value="all">Semua</option>
              <option value="menipis">⚠ Menipis (≤{LOW_STOCK_THRESHOLD})</option>
              <option value="low">Rendah (≤50)</option>
              <option value="medium">Sedang (51-200)</option>
              <option value="high">Tinggi (&gt;200)</option>
            </select>
          </div>
        </div>

        {/* Tabel */}
        <div className="table-card">
          <table className="products-table">
            <thead>
              <tr>
                <th>No.</th>
                <th>Nama Produk</th>
                <th>Harga</th>
                <th>Stok</th>
                <th>Deskripsi</th>
                <th>Gambar</th>
                <th>Ulasan</th>
                <th>Dibuat Pada</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: "center", padding: "40px" }}>
                    Mengambil data...
                  </td>
                </tr>
              ) : pageItems.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: "center", padding: "40px", color: "#aaa" }}>
                    Tidak ada produk ditemukan.
                  </td>
                </tr>
              ) : pageItems.map((p, idx) => (
                <tr key={p.id}>
                  <td>{(safePage - 1) * PER_PAGE + idx + 1}.</td>
                  <td className="td-name">
                    <Link href={`/admin/products/${p.id}`} className="hover:underline" title="Lihat detail">{p.nama}</Link>
                  </td>
                  <td>
                    {p.isPromo && p.hargaPromo ? (
                      <>
                        <span style={{ color: "#e5484d", fontWeight: 700 }}>{fmtRupiah(p.hargaPromo)}</span>
                        <div style={{ fontSize: 11.5, color: "#aaa", textDecoration: "line-through" }}>{fmtRupiah(p.harga)}</div>
                      </>
                    ) : fmtRupiah(p.harga)}
                    {fmtUkuran(p.satuan, p.unit) && (
                      <div style={{ fontSize: 11.5, color: "#888", marginTop: 2 }}>/ {fmtUkuran(p.satuan, p.unit)}</div>
                    )}
                  </td>
                  <td>
                    <span className={`stok-badge ${p.stok <= 50 ? "stok-low" : p.stok <= 200 ? "stok-medium" : "stok-high"}`}>
                      {p.stok}
                    </span>
                    {p.stok <= LOW_STOCK_THRESHOLD && (
                      <div style={{ fontSize: 11, fontWeight: 600, color: p.stok <= 0 ? "#e5484d" : "#d97706", marginTop: 3 }}>
                        {p.stok <= 0 ? "Habis" : "⚠ Menipis"}
                      </div>
                    )}
                  </td>
                  <td className="td-desc">
                    {p.deskripsi || <span className="td-empty">—</span>}
                  </td>
                  <td className="img-container">
                    <img src={p.gambar} className="img-thumb" alt={p.nama} />
                  </td>
                  {/* Kolom Ulasan */}
                  <td className="img-container">
                    <button
                      className="btn-icon review"
                      title="Lihat Ulasan"
                      onClick={() => fetchUlasan(p)}
                    >
                      <ReviewIcon />
                    </button>
                  </td>
                  <td className="td-date">{fmtDate(p.dibuatPada)}</td>
                  <td>
                    <div className="action-cell">
                      <button
                        className="btn-icon edit"
                        title="Edit"
                        onClick={() => {
                          setEditTarget(p);
                          setForm({
                            nama: p.nama,
                            harga: String(p.harga),
                            stok: String(p.stok),
                            deskripsi: p.deskripsi,
                            kelompok: p.kelompok ? String(p.kelompok) : "",
                            wilayah: p.wilayah ? String(p.wilayah) : "",
                            satuan: p.satuan ? String(p.satuan) : "",
                            unit: p.unit || "gr",
                            isPromo: p.isPromo,
                            hargaPromo: p.hargaPromo ? String(p.hargaPromo) : "",
                          });
                          setSelectedFile(null);
                          setModalMode("edit");
                        }}
                      ><EditIcon /></button>
                      <button
                        className="btn-icon delete"
                        title="Hapus"
                        onClick={() => setDeleteTarget(p)}
                      ><DeleteIcon /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="pagination-row">
          <span className="pagination-info">
            Menampilkan {filtered.length === 0 ? 0 : startItem}–{endItem} dari {filtered.length} produk
          </span>
          <div className="pagination-controls">
            <button className="pg-btn" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={safePage === 1}>
              Prev
            </button>
            {getPageNumbers().map((pg, i) =>
              pg === "..." ? (
                <span key={`e-${i}`} className="pg-ellipsis">...</span>
              ) : (
                <button
                  key={`p-${pg}`}
                  className={`pg-btn ${safePage === pg ? "active" : ""}`}
                  onClick={() => setCurrentPage(pg as number)}
                >{pg}</button>
              )
            )}
            <button className="pg-btn" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={safePage === totalPages}>
              Next
            </button>
          </div>
        </div>
      </div>

      {/* MODAL ADD / EDIT */}
      {modalMode && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={closeModal} title="Tutup">
              <CloseIcon />
            </button>
            <div className="modal-content">
              <div className="modal-title">
                {modalMode === "add" ? "Tambah Produk" : "Edit Produk"}
              </div>
              <div className="modal-sub">
                {modalMode === "add" ? "Isi data produk baru di bawah ini" : `Mengedit: ${editTarget?.nama}`}
              </div>

              <div className="form-group">
                <label className="form-label">
                  Nama Produk <span className="form-required">*</span>
                </label>
                <input
                  className="form-input"
                  placeholder="Contoh: Rumput Laut Kering"
                  value={form.nama}
                  onChange={(e) => setForm((prev) => ({ ...prev, nama: e.target.value }))}
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">
                    Harga (Rp) <span className="form-required">*</span>
                  </label>
                  <input
                    className="form-input"
                    type="number"
                    placeholder="25000"
                    value={form.harga}
                    onChange={(e) => setForm((prev) => ({ ...prev, harga: e.target.value }))}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Stok <span className="form-required">*</span>
                  </label>
                  <input
                    className="form-input"
                    type="number"
                    placeholder="100"
                    value={form.stok}
                    onChange={(e) => setForm((prev) => ({ ...prev, stok: e.target.value }))}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="produk-satuan">Ukuran / Berat per Produk</label>
                  <input
                    id="produk-satuan"
                    className="form-input"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="500"
                    value={form.satuan}
                    onChange={(e) => setForm((prev) => ({ ...prev, satuan: e.target.value }))}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="produk-unit">Satuan</label>
                  <select
                    id="produk-unit"
                    className="form-input"
                    value={form.unit}
                    onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
                  >
                    {(UNIT_OPTIONS.includes(form.unit) ? UNIT_OPTIONS : [form.unit, ...UNIT_OPTIONS]).map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={form.isPromo}
                      onChange={(e) => setForm((prev) => ({ ...prev, isPromo: e.target.checked }))}
                    />
                    Sedang promo
                  </label>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="produk-harga-promo">Harga Promo (Rp)</label>
                  <input
                    id="produk-harga-promo"
                    className="form-input"
                    type="number"
                    min="1"
                    placeholder={form.harga ? `< ${form.harga}` : "20000"}
                    disabled={!form.isPromo}
                    value={form.hargaPromo}
                    onChange={(e) => setForm((prev) => ({ ...prev, hargaPromo: e.target.value }))}
                  />
                </div>
              </div>

              <p className="form-hint">
                Isi dalam gr/ml (1 kg = 1000 gr). Ditampilkan otomatis, mis. Rp25.000 / 1 kg. Tidak perlu ditulis lagi di deskripsi.
              </p>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="produk-kelompok">Kelompok Bahan Pangan</label>
                  <select
                    id="produk-kelompok"
                    className="form-input"
                    value={form.kelompok}
                    onChange={(e) => setForm((prev) => ({ ...prev, kelompok: e.target.value }))}
                  >
                    <option value="">Belum ditentukan</option>
                    {catalogOptions.kelompok.map((k) => (
                      <option key={k.id} value={k.id}>{k.nama}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="produk-wilayah">Asal Wilayah</label>
                  <select
                    id="produk-wilayah"
                    className="form-input"
                    value={form.wilayah}
                    onChange={(e) => setForm((prev) => ({ ...prev, wilayah: e.target.value }))}
                  >
                    <option value="">Belum ditentukan</option>
                    {catalogOptions.wilayah.map((w) => (
                      <option key={w.id} value={w.id}>{w.nama}</option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="form-hint">
                Kelompok & asal wilayah dipakai untuk rekomendasi. Produk dari provinsi pembeli diprioritaskan.
              </p>

              <div className="form-group">
                <label className="form-label">Deskripsi</label>
                <textarea
                  className="form-textarea"
                  placeholder="Tuliskan deskripsi produk..."
                  value={form.deskripsi}
                  onChange={(e) => setForm((prev) => ({ ...prev, deskripsi: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Gambar Produk</label>
                {modalMode === "edit" && editTarget?.gambar && (
                  <div className="form-img-preview">
                    <img src={editTarget.gambar} alt="preview" className="form-img-thumb" />
                    <span className="form-img-hint">Gambar saat ini — upload baru untuk mengganti</span>
                  </div>
                )}
                <div
                  className="form-upload-area"
                  onClick={() => document.getElementById('file-upload')?.click()}
                >
                  <FileIcon />
                  <span>{selectedFile ? selectedFile.name : "Klik untuk pilih gambar"}</span>
                  <input
                    id="file-upload"
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                </div>
                {selectedFile && (
                  <span style={{ fontSize: 12, color: "#888", marginTop: 4, display: "block" }}>
                    {selectedFile.name}
                  </span>
                )}
              </div>

              <button
                className="btn-modal-submit"
                onClick={handleSubmit}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Menyimpan..." : modalMode === "add" ? "Tambah Produk" : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DELETE */}
      {deleteTarget && (
        <div className="modal-backdrop" onClick={() => setDeleteTarget(null)}>
          <div className="warning-box" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setDeleteTarget(null)} title="Tutup">
              <CloseIcon />
            </button>
            <div className="warning-header">
              <div className="warning-title-row">
                <div className="warning-icon">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                </div>
                <span className="warning-title">Hapus Produk</span>
              </div>
            </div>
            <p className="warning-text">
              Yakin ingin menghapus <b>{deleteTarget.nama}</b>? Tindakan ini tidak bisa dibatalkan.
            </p>
            <div className="warning-actions">
              <button className="btn-warn-yes" onClick={handleDelete}>Hapus</button>
              <button className="btn-warn-no" onClick={() => setDeleteTarget(null)}>Batal</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ULASAN */}
      {ulasanTarget && (
        <div className="modal-backdrop" onClick={() => setUlasanTarget(null)}>
          <div className="modal-box ulasan-modal-box" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setUlasanTarget(null)} title="Tutup">
              <CloseIcon />
            </button>
            <div className="modal-content">
              <div className="modal-title">Ulasan Produk</div>
              <div className="modal-sub">{ulasanTarget.nama}</div>

              {ulasanLoading ? (
                <div className="ulasan-loading">Memuat ulasan...</div>
              ) : ulasanList.length === 0 ? (
                <div className="ulasan-empty">Belum ada ulasan untuk produk ini.</div>
              ) : (
                <div className="table-card ulasan-table-wrap">
                  <table className="products-table ulasan-table">
                    <thead>
                      <tr>
                        <th>No.</th>
                        <th>Pengguna</th>
                        <th>Rating</th>
                        <th>Komentar</th>
                        <th>Tanggal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ulasanList.map((u, idx) => (
                        <tr key={u.id}>
                          <td>{idx + 1}.</td>
                          <td className="td-name" style={{ fontSize: "13px" }}>{u.nama_user}</td>
                          <td>
                            <div className="star-row">{renderStars(u.rating)}</div>
                          </td>
                          <td className="td-desc" style={{ maxWidth: "260px" }}>
                            {u.komentar || <span className="td-empty">—</span>}
                          </td>
                          <td className="td-date">{fmtDate(u.dibuat_pada)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}