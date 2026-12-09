"use client";

import { useState } from "react";

/** Bagikan resep: pakai menu share bawaan HP kalau ada, kalau tidak salin link. */
export default function ShareRecipeButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.href;
    const text = `Coba resep ${title} di Panganesia!`;
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* dibatalkan pengguna */
    }
  };

  return (
    <button type="button" className="meta-pill share-pill" onClick={share} aria-label="Bagikan resep">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
      </svg>
      {copied ? "Link disalin!" : "Bagikan"}
    </button>
  );
}
