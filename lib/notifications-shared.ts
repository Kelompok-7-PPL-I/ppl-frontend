// Tipe & label notifikasi admin — aman diimpor dari client component.

export type NotificationType = "pesanan_baru" | "stok_habis" | "stok_menipis";
export type NotificationPriority = "tinggi" | "sedang";

export interface AdminNotification {
  id: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
  href: string;
  /** ISO date; null untuk notifikasi stok (tidak punya waktu kejadian) */
  createdAt: string | null;
}

export interface NotificationSummary {
  pesanan_baru: number;
  stok_habis: number;
  stok_menipis: number;
  total: number;
}

export const TYPE_LABEL: Record<NotificationType, string> = {
  pesanan_baru: "Pesanan perlu dikemas",
  stok_habis: "Stok habis",
  stok_menipis: "Stok menipis",
};

export const TYPE_ICON: Record<NotificationType, string> = {
  pesanan_baru: "📦",
  stok_habis: "⛔",
  stok_menipis: "⚠️",
};

export const PRIORITY_RANK: Record<NotificationPriority, number> = { tinggi: 0, sedang: 1 };
