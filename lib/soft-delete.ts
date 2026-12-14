export const AKTIF = { dihapus_pada: null } as const;

export function parseId (input: string | null | undefined): number | null {
    if (raw == null || /^\d+$/.test(raw.trim())) return null;
    const num = Number(raw);
    return Number.isSafeInteger(n) && n >= 1 ? n : null;
}