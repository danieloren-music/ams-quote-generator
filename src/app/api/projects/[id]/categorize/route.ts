import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { categorizeItems } from '@/lib/gemini';
import { UserError } from '@/lib/action';

export const runtime = 'nodejs';
export const maxDuration = 60;
const CHUNK = 40;      // פריטים לקריאת Gemini אחת
const PARALLEL = 3;    // קריאות במקביל בכל בקשה: ~120 פריטים בכל סבב

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'נדרשת התחברות' }, { status: 401 });
  try {
    const { data: cats, error: catsError } = await supabase.from('categories').select('id,name').order('sort');
    if (catsError) {
      console.error('categorize categories', catsError.code, catsError.message);
      throw new UserError('לא ניתן לטעון קטגוריות');
    }
    if (!cats?.length) throw new UserError('אין קטגוריות. הוסיפו קטגוריות בעמוד הספקים');
    const { data: items, error: itemsError } = await supabase.from('bom_items')
      .select('id,item,description,mpn,manufacturer')
      .eq('project_id', id).is('category_id', null).eq('category_source', 'none').order('row_index').limit(CHUNK * PARALLEL);
    if (itemsError) {
      console.error('categorize items', itemsError.code, itemsError.message);
      throw new UserError('לא ניתן לטעון את פריטי ה-BOM לסיווג');
    }

    let processed = 0;
    if (items?.length) {
      const byName = new Map(cats.map((c) => [c.name, c.id]));
      const chunks: typeof items[] = [];
      for (let k = 0; k < items.length; k += CHUNK) chunks.push(items.slice(k, k + CHUNK));
      // כל חבילה רצה במקביל; כישלון של חבילה אחת לא מאבד את האחרות
      const settled = await Promise.allSettled(chunks.map(async (chunk) => {
        const list = chunk.map((it, idx) => ({ idx, item: it.item, description: it.description, mpn: it.mpn, manufacturer: it.manufacturer }));
        const results = await categorizeItems(cats, list);
        const saved = await Promise.all(chunk.map((it, idx) => {
          const r = results.find((x) => x.idx === idx);
          const catId = r ? byName.get(r.category) ?? null : null;
          return supabase.from('bom_items').update({
            category_id: catId, category_source: 'ai', category_confidence: catId ? Math.max(0, Math.min(1, r?.confidence ?? 0)) : 0,
          }).eq('id', it.id).eq('project_id', id);
        }));
        const failed = saved.find((r) => r.error);
        if (failed?.error) {
          console.error('categorize save', failed.error.code, failed.error.message);
          throw new UserError(`שמירת הסיווג נכשלה [${failed.error.code ?? '?'}]`);
        }
      }));
      const bad = settled.filter((s): s is PromiseRejectedResult => s.status === 'rejected');
      if (bad.length === settled.length) throw bad[0].reason; // הכל נכשל: מציגים את הסיבה
      if (bad.length) console.error('categorize partial failure', bad.length, '/', settled.length);
      processed = settled.reduce((n, r, i) => n + (r.status === 'fulfilled' ? chunks[i].length : 0), 0);

      // קטגוריות שלא דורשות RFQ
      const { data: noRfq, error: noRfqError } = await supabase.from('categories').select('id').eq('requires_rfq', false);
      if (noRfqError) {
        console.error('categorize non-RFQ categories', noRfqError.code, noRfqError.message);
        throw new UserError('לא ניתן לטעון הגדרות קטגוריה');
      }
      if (noRfq?.length) {
        const { error } = await supabase.from('bom_items').update({ sourcing: 'not_required' })
          .eq('project_id', id).eq('sourcing', 'rfq').eq('category_source', 'ai').in('category_id', noRfq.map((c) => c.id));
        if (error) {
          console.error('categorize non-RFQ update', error.code, error.message);
          throw new UserError('עדכון מקור האספקה נכשל');
        }
      }
    }
    const { count, error: countError } = await supabase.from('bom_items').select('*', { count: 'exact', head: true })
      .eq('project_id', id).is('category_id', null).eq('category_source', 'none');
    if (countError) {
      console.error('categorize remaining count', countError.code, countError.message);
      throw new UserError('לא ניתן לבדוק כמה פריטים נותרו לסיווג');
    }
    return NextResponse.json({ ok: true, processed, remaining: count ?? 0 });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error('categorize', e);
    return NextResponse.json({ error: 'אירעה שגיאה בסיווג. נסו שוב' }, { status: 500 });
  }
}
