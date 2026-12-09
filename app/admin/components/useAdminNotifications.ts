"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminNotification, NotificationSummary } from "@/lib/notifications-shared";

const EMPTY: NotificationSummary = { pesanan_baru: 0, stok_habis: 0, stok_menipis: 0, total: 0 };

/** Ambil notifikasi admin + refresh berkala (default 60 detik). */
export function useAdminNotifications(pollMs = 60_000) {
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [summary, setSummary] = useState<NotificationSummary>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/notifications", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setItems(data.items ?? []);
      setSummary(data.summary ?? EMPTY);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, pollMs);
    // Refresh juga saat tab kembali aktif
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load, pollMs]);

  return { items, summary, loading, error, reload: load };
}
