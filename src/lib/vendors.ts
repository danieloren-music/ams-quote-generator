/** התאמת שמות ספקים: "McMaster-Carr Supply Co." ו-"mcmaster carr" נחשבים לאותו ספק. בטוח לשימוש בלקוח ובשרת. */
const SUFFIXES = new Set(['ltd', 'limited', 'inc', 'incorporated', 'llc', 'corp', 'corporation', 'co', 'company', 'gmbh', 'ag', 'bv', 'srl', 'sa', 'plc', 'lp', 'בעמ', 'בע״מ']);
const NON_WORD = new RegExp('[^\\p{L}\\p{N}\\s]', 'gu'); // בנייה דינמית: דגל unicode עם target=ES2017

export function vendorKey(name: string | null | undefined): string {
  if (!name) return '';
  const tokens = name.toLowerCase().replace(/["'״׳]/g, '').replace(NON_WORD, ' ').split(/\s+/).filter(Boolean);
  const core = tokens.filter((t) => !SUFFIXES.has(t));
  return (core.length ? core : tokens).join('');
}

export interface VendorGroup { key: string; name: string; itemIds: string[] }

/** קיבוץ פריטים לפי שם הספק שבקובץ */
export function groupByVendor<T extends { id: string; vendor_name: string | null }>(items: T[]): VendorGroup[] {
  const m = new Map<string, { names: Map<string, number>; ids: string[] }>();
  for (const it of items) {
    const key = vendorKey(it.vendor_name);
    if (!key) continue;
    const g = m.get(key) ?? { names: new Map<string, number>(), ids: [] as string[] };
    g.names.set(it.vendor_name!.trim(), (g.names.get(it.vendor_name!.trim()) ?? 0) + 1);
    g.ids.push(it.id);
    m.set(key, g);
  }
  return [...m.entries()]
    .map(([key, g]) => ({ key, name: [...g.names.entries()].sort((a, b) => b[1] - a[1])[0][0], itemIds: g.ids }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
