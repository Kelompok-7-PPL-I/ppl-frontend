// BE2
export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 10;
export const MAX_Q_LENGTH = 100;
export const URUT_VALID = ["terbaru", "nama"] as const;
export type Urut = (typeof URUT_VALID)[number];

export type ListQuery = { q: string; urut: Urut; page: number; limit: number };
export type ParseResult =
  | { ok: true; value: ListQuery }
  | { ok: false; error: string };

/** true kalau salah satu dari q / urut / page / limit dikirim (mode daftar berhalaman). */
export function hasListParams(sp: URLSearchParams): boolean {
  return ["q", "urut", "page", "limit"].some((k) => sp.has(k));
}

// Hanya angka bulat positif murni ("2"), bukan "2.5", "1e1", "abc", "-1", atau "".
function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

export function parseListQuery(sp: URLSearchParams): ParseResult {
  const q = (sp.get("q") ?? "").trim();
  if (q.length > MAX_Q_LENGTH) {
    return { ok: false, error: `Parameter q maksimal ${MAX_Q_LENGTH} karakter` };
  }

  let urut: Urut = "terbaru";
  if (sp.has("urut")) {
    const raw = (sp.get("urut") ?? "").trim();
    if (!(URUT_VALID as readonly string[]).includes(raw)) {
      return { ok: false, error: `Parameter urut harus salah satu dari: ${URUT_VALID.join(", ")}` };
    }
    urut = raw as Urut;
  }

  let page = 1;
  if (sp.has("page")) {
    const n = parsePositiveInt(sp.get("page") ?? "");
    if (n === null) return { ok: false, error: "Parameter page harus bilangan bulat >= 1" };
    page = n;
  }

  let limit = DEFAULT_LIMIT;
  if (sp.has("limit")) {
    const n = parsePositiveInt(sp.get("limit") ?? "");
    if (n === null || n > MAX_LIMIT) {
      return { ok: false, error: `Parameter limit harus bilangan bulat 1 sampai ${MAX_LIMIT}` };
    }
    limit = n;
  }

  return { ok: true, value: { q, urut, page, limit } };
}
