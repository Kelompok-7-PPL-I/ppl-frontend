"use client";

import { useState } from "react";

/** Daftar alat & bahan yang bisa dicentang satu per satu (bahan yang sudah siap dicoret). */
export default function IngredientChecklist({ items }: { items: string[] }) {
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const toggle = (i: number) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  const list = items.map((s) => s.trim()).filter(Boolean);

  return (
    <>
      {list.length > 0 && (
        <p className="ingredients-progress">
          {checked.size}/{list.length} siap
        </p>
      )}
      <ul className="ingredients-list">
        {list.map((item, index) => {
          const isChecked = checked.has(index);
          return (
            <li key={index}>
              <label className={`ingredient-item ${isChecked ? "is-checked" : ""}`}>
                <input
                  type="checkbox"
                  className="ingredient-checkbox"
                  checked={isChecked}
                  onChange={() => toggle(index)}
                />
                <span className="ingredient-text">{item}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </>
  );
}
