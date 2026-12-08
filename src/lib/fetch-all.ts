import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase מחזיר עד 1000 שורות לבקשה, בשקט. כדי ש-BOM גדול לא ייחתך מביאים בעמודים.
 * (שדות הקריאה מופרדים בפסיק, כמו ב-select רגיל)
 */
export async function fetchAllItems<T>(supabase: SupabaseClient, projectId: string, columns = '*'): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('bom_items').select(columns)
      .eq('project_id', projectId).order('row_index').order('id').range(from, from + 999);
    if (error) {
      console.error('fetchAllItems', error.code, error.message);
      throw new Error('Failed to load the complete BOM item list.');
    }
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function fetchAllOccurrences<T>(supabase: SupabaseClient, projectId: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('bom_occurrences').select('*')
      .eq('project_id', projectId).order('source_row_index').order('id').range(from, from + 999);
    if (error) {
      console.error('fetchAllOccurrences', error.code, error.message);
      throw new Error('Failed to load the complete BOM product tree.');
    }
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
