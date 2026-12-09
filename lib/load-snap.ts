"use client";

const SNAP_SRC = "https://app.sandbox.midtrans.com/snap/snap.js";

/** Muat Snap.js Midtrans sekali, lalu kembalikan objek window.snap. */
export function loadSnap(): Promise<any> {
  const w = window as any;
  if (w.snap) return Promise.resolve(w.snap);
  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SNAP_SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = SNAP_SRC;
      script.setAttribute("data-client-key", (process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || "").trim());
      document.head.appendChild(script);
    }
    script.addEventListener("load", () => (w.snap ? resolve(w.snap) : reject(new Error("Snap tidak tersedia"))));
    script.addEventListener("error", () => reject(new Error("Gagal memuat Snap")));
  });
}
