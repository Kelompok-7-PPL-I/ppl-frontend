"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/app/context/ToastContext";
import { useAdminNotifications } from "./useAdminNotifications";
import { TYPE_ICON, PRIORITY_RANK } from "@/lib/notifications-shared";

const BellIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
);

// Toast ringkasan cukup sekali per sesi browser, bukan setiap pindah halaman admin
const TOAST_FLAG = "panganesia:adminNotifToastShown";

/**
 * Lonceng notifikasi admin.
 * Desktop: arahkan kursor → ringkasan muncul. Klik / tap → buka-tutup ringkasan (untuk layar sentuh).
 * Ringkasan berisi jumlah per jenis + 5 notifikasi terpenting, dan tautan ke /admin/notifications.
 */
export default function NotificationBell({ className = "topbar-bell" }: { className?: string }) {
  const { toast } = useToast();
  const router = useRouter();
  const { items, summary, loading } = useAdminNotifications();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Toast sekali per sesi kalau ada yang perlu ditindaklanjuti
  useEffect(() => {
    if (loading || summary.total === 0) return;
    let shown = false;
    try { shown = sessionStorage.getItem(TOAST_FLAG) === "1"; } catch {}
    if (shown) return;
    const parts = [
      summary.pesanan_baru && `${summary.pesanan_baru} pesanan perlu dikemas`,
      summary.stok_habis && `${summary.stok_habis} produk habis`,
      summary.stok_menipis && `${summary.stok_menipis} stok menipis`,
    ].filter(Boolean);
    toast.warning("Perlu ditindaklanjuti", parts.join(" • "));
    try { sessionStorage.setItem(TOAST_FLAG, "1"); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, summary.total]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const hoverOpen = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (window.matchMedia("(hover: hover)").matches) setOpen(true);
  };
  const hoverClose = () => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    closeTimer.current = setTimeout(() => setOpen(false), 180);
  };

  const top = [...items]
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
    .slice(0, 5);

  const summaryRows = [
    { key: "pesanan_baru", label: "Pesanan perlu dikemas", count: summary.pesanan_baru, color: "#2f7d32", href: "/admin/notifications?jenis=pesanan" },
    { key: "stok_habis", label: "Stok habis", count: summary.stok_habis, color: "#e5484d", href: "/admin/notifications?jenis=stok" },
    { key: "stok_menipis", label: "Stok menipis", count: summary.stok_menipis, color: "#d97706", href: "/admin/notifications?jenis=stok" },
  ];

  return (
    <div ref={wrapRef} className="notif-bell-wrap" onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
      <button
        className={className}
        aria-label={summary.total ? `${summary.total} notifikasi` : "Notifikasi"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        style={{ position: "relative" }}
      >
        <BellIcon />
        {summary.total > 0 && (
          <span className="notif-badge">{summary.total > 99 ? "99+" : summary.total}</span>
        )}
      </button>

      {open && (
        <div className="notif-popover" role="dialog" aria-label="Ringkasan notifikasi">
          <div className="notif-popover-head">
            <span>Notifikasi</span>
            {summary.total > 0 && <span className="notif-popover-count">{summary.total}</span>}
          </div>

          {loading ? (
            <div className="notif-empty">Memuat…</div>
          ) : summary.total === 0 ? (
            <div className="notif-empty">🎉 Semua aman — tidak ada yang perlu ditindaklanjuti.</div>
          ) : (
            <>
              <div className="notif-summary">
                {summaryRows.filter((r) => r.count > 0).map((r) => (
                  <Link key={r.key} href={r.href} className="notif-summary-row" onClick={() => setOpen(false)}>
                    <span className="notif-dot" style={{ background: r.color }} />
                    <span className="notif-summary-label">{r.label}</span>
                    <strong style={{ color: r.color }}>{r.count}</strong>
                  </Link>
                ))}
              </div>
              <div className="notif-section-label">Paling penting</div>
              {top.map((n) => (
                <button
                  key={n.id}
                  className="notif-item"
                  onClick={() => { setOpen(false); router.push(n.href); }}
                >
                  <span className="notif-item-icon">{TYPE_ICON[n.type]}</span>
                  <span className="notif-item-text">
                    <span className="notif-item-title">{n.title}</span>
                    <span className="notif-item-msg">{n.message}</span>
                  </span>
                  {n.priority === "tinggi" && <span className="notif-pill">Penting</span>}
                </button>
              ))}
            </>
          )}

          <Link href="/admin/notifications" className="notif-see-all" onClick={() => setOpen(false)}>
            Lihat semua notifikasi →
          </Link>
        </div>
      )}
    </div>
  );
}
