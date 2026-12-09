"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import "./page.css";
import NotificationBell from "@/app/admin/components/NotificationBell";
import { useAdminNotifications } from "@/app/admin/components/useAdminNotifications";
import {
  PRIORITY_RANK,
  TYPE_ICON,
  TYPE_LABEL,
  type AdminNotification,
} from "@/lib/notifications-shared";

type JenisFilter = "semua" | "pesanan" | "stok";
type SortMode = "prioritas" | "terbaru" | "terlama";

const timeAgo = (iso: string | null) => {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} hari lalu`;
  return new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
};

const matchJenis = (n: AdminNotification, jenis: JenisFilter) =>
  jenis === "semua" || (jenis === "pesanan" ? n.type === "pesanan_baru" : n.type !== "pesanan_baru");

export default function AdminNotificationsPage() {
  const { items, summary, loading, error, reload } = useAdminNotifications(30_000);
  const [jenis, setJenis] = useState<JenisFilter>("semua");
  const [sort, setSort] = useState<SortMode>("prioritas");
  const [search, setSearch] = useState("");
  const [onlyImportant, setOnlyImportant] = useState(false);

  // Link dari lonceng: /admin/notifications?jenis=pesanan|stok
  useEffect(() => {
    const j = new URLSearchParams(window.location.search).get("jenis");
    if (j === "pesanan" || j === "stok") setJenis(j);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter(
      (n) =>
        matchJenis(n, jenis) &&
        (!onlyImportant || n.priority === "tinggi") &&
        (!q || `${n.title} ${n.message}`.toLowerCase().includes(q))
    );
    const time = (n: AdminNotification) => (n.createdAt ? new Date(n.createdAt).getTime() : 0);
    return list.sort((a, b) => {
      if (sort === "terbaru") return time(b) - time(a);
      if (sort === "terlama") return time(a) - time(b);
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || time(a) - time(b);
    });
  }, [items, jenis, sort, search, onlyImportant]);

  const counts: Record<JenisFilter, number> = {
    semua: summary.total,
    pesanan: summary.pesanan_baru,
    stok: summary.stok_habis + summary.stok_menipis,
  };

  return (
    <>
      <div className="topbar">
        <div className="topbar-search-wrap">
          <input
            type="text"
            placeholder="Cari notifikasi…"
            className="topbar-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <NotificationBell />
      </div>

      <div className="notif-page">
        <div className="notif-page-header">
          <div>
            <h1>Notifikasi</h1>
            <p>Hal yang perlu ditindaklanjuti. Notifikasi hilang sendiri setelah pesanan dikirim atau stok ditambah.</p>
          </div>
          <button className="notif-refresh" onClick={reload} disabled={loading}>
            ↻ Muat ulang
          </button>
        </div>

        <div className="notif-cards">
          <div className="notif-card green">
            <span>Pesanan perlu dikemas</span>
            <strong>{summary.pesanan_baru}</strong>
          </div>
          <div className="notif-card red">
            <span>Stok habis</span>
            <strong>{summary.stok_habis}</strong>
          </div>
          <div className="notif-card orange">
            <span>Stok menipis</span>
            <strong>{summary.stok_menipis}</strong>
          </div>
        </div>

        <div className="notif-toolbar">
          <div className="notif-tabs" role="tablist">
            {(["semua", "pesanan", "stok"] as JenisFilter[]).map((j) => (
              <button
                key={j}
                role="tab"
                aria-selected={jenis === j}
                className={`notif-tab ${jenis === j ? "active" : ""}`}
                onClick={() => setJenis(j)}
              >
                {j === "semua" ? "Semua" : j === "pesanan" ? "Pesanan" : "Stok"}
                <span className="notif-tab-count">{counts[j]}</span>
              </button>
            ))}
          </div>
          <div className="notif-controls">
            <label className="notif-check">
              <input type="checkbox" checked={onlyImportant} onChange={(e) => setOnlyImportant(e.target.checked)} />
              Penting saja
            </label>
            <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label="Urutkan">
              <option value="prioritas">Urutkan: Prioritas</option>
              <option value="terbaru">Urutkan: Terbaru</option>
              <option value="terlama">Urutkan: Terlama</option>
            </select>
          </div>
        </div>

        <div className="notif-list">
          {loading ? (
            <div className="notif-list-empty">Memuat notifikasi…</div>
          ) : error ? (
            <div className="notif-list-empty">Gagal memuat notifikasi. <button onClick={reload}>Coba lagi</button></div>
          ) : filtered.length === 0 ? (
            <div className="notif-list-empty">
              {items.length === 0 ? "🎉 Semua aman — tidak ada yang perlu ditindaklanjuti." : "Tidak ada notifikasi yang cocok dengan filter."}
            </div>
          ) : (
            filtered.map((n) => (
              <div key={n.id} className={`notif-row ${n.priority === "tinggi" ? "important" : ""}`}>
                <span className="notif-row-icon">{TYPE_ICON[n.type]}</span>
                <div className="notif-row-body">
                  <div className="notif-row-top">
                    <span className="notif-row-type">{TYPE_LABEL[n.type]}</span>
                    {n.priority === "tinggi" && <span className="notif-pill">Penting</span>}
                    {n.createdAt && <span className="notif-row-time">{timeAgo(n.createdAt)}</span>}
                  </div>
                  <div className="notif-row-title">{n.title}</div>
                  <div className="notif-row-msg">{n.message}</div>
                </div>
                <Link href={n.href} className="notif-row-action">
                  {n.type === "pesanan_baru" ? "Proses" : "Atur stok"}
                </Link>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
