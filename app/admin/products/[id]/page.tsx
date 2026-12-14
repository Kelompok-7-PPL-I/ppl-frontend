"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import "../page.css";
import { useToast } from "@/app/context/ToastContext";

interface Produk {
  id_produk: number;
  nama_produk: string;
  harga: number;
  stok: number;
  deskripsi: string;
  gambar_url: string;
}

export default function DetailProdukPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();

  const [produk, setProduk] = useState<Produk | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchProduk = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/products");
      if (!res.ok) {
        throw new Error("Gagal memuat produk.");
      }

      const data: Produk[] = await res.json();
      const hasil = data.find((p) => p.id_produk === Number(id));

      if (hasil) {
        setProduk(hasil);
      } else {
        setProduk(null);
      }
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Terjadi kesalahan.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProduk();
  }, []);

  const handleDelete = async () => {
    if (!produk) {
      return;
    }
    if (deleting) {
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch(`/api/products?id=${produk.id_produk}`, { method: "DELETE" });

      if (!res.ok) {
        let pesan = "Gagal menghapus produk";
        try {
          const data = await res.json();
          if (data.error) {
            pesan = data.error;
          }
        } catch {
          pesan = "Gagal menghapus produk";
        }
        throw new Error(pesan);
      }

      toast.success("Produk berhasil dihapus");
      router.push("/admin/products");
    } catch (err) {
      if (err instanceof Error) {
        toast.danger(err.message);
      } else {
        toast.danger("Gagal menghapus produk");
      }
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  const tutupDialog = () => {
    if (!deleting) {
      setConfirmOpen(false);
    }
  };

  if (loading) {
    return <p className="products-page text-gray-700">Memuat produk...</p>;
  }

  if (error) {
    return (
      <div className="products-page">
        <div role="alert" className="rounded-lg bg-red-50 text-red-700" style={{ padding: 16 }}>
          {error}
          <button onClick={fetchProduk} className="underline font-semibold" style={{ marginLeft: 12 }}>
            Coba lagi
          </button>
        </div>
      </div>
    );
  }

  if (!produk) {
    return (
      <div className="products-page text-gray-700">
        <p>Produk tidak ditemukan.</p>
        <Link href="/admin/products" className="underline">Kembali ke daftar</Link>
      </div>
    );
  }

  let gambar = "/images/corn-1.jpg";
  if (produk.gambar_url) {
    gambar = produk.gambar_url;
  }

  let deskripsi = "Belum ada deskripsi.";
  if (produk.deskripsi) {
    deskripsi = produk.deskripsi;
  }

  let teksTombolHapus = "Hapus";
  if (deleting) {
    teksTombolHapus = "Menghapus...";
  }

  return (
    <div className="products-page">
      <Link href="/admin/products" className="text-sm font-semibold text-[#062F24] hover:underline">
        &larr; Kembali ke daftar produk
      </Link>

      <div className="table-card flex flex-col md:flex-row gap-6" style={{ padding: 24 }}>
        <img
          src={gambar}
          alt={produk.nama_produk}
          className="w-full md:w-64 h-64 object-cover rounded-lg"
        />
        <div className="flex-1 flex flex-col gap-2 text-gray-700">
          <h1 className="text-2xl font-bold text-[#062F24]">{produk.nama_produk}</h1>
          <p>Harga: Rp {produk.harga}</p>
          <p>Stok: {produk.stok}</p>
          <p>{deskripsi}</p>

          <button
            onClick={() => setConfirmOpen(true)}
            className="self-start rounded-lg bg-[#e5484d] text-white font-semibold"
            style={{ padding: "8px 16px", marginTop: 8 }}
          >
            Hapus Produk
          </button>
        </div>
      </div>

      {confirmOpen && (
        <div className="modal-backdrop" onClick={tutupDialog}>
          <div className="warning-box" onClick={(e) => e.stopPropagation()}>
            <p className="warning-title">Hapus Produk</p>
            <p className="warning-text">
              Yakin ingin menghapus <b>{produk.nama_produk}</b>? Tindakan ini tidak bisa dibatalkan.
            </p>
            <div className="warning-actions">
              <button className="btn-warn-yes" onClick={handleDelete} disabled={deleting}>
                {teksTombolHapus}
              </button>
              <button className="btn-warn-no" onClick={() => setConfirmOpen(false)} disabled={deleting}>
                Batal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
