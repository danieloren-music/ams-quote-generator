import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { lookupSupplier } from '@/lib/gemini';
import { UserError } from '@/lib/action';

export const runtime = 'nodejs';
export const maxDuration = 60;

const body = z.object({ vendors: z.array(z.string().trim().min(1).max(120)).min(1).max(5) });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** מחפש ב-Google (דרך Gemini) פרטי קשר של ספקים שמופיעים ב-BOM של הפרויקט. עד 5 ספקים בקריאה, במקביל. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: 'פרויקט לא נמצא' }, { status: 404 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'נדרשת התחברות' }, { status: 401 });
  try {
    const v = body.parse(await req.json().catch(() => null));
    // רק שמות שבאמת קיימים ב-BOM של הפרויקט (לא משתמשים ב-AI כשרת חיפוש כללי)
    const { data: rows, error } = await supabase.from('bom_items').select('vendor_name,description,mpn')
      .eq('project_id', id).in('vendor_name', v.vendors).limit(2000);
    if (error) {
      console.error('supplier lookup BOM query', error.code, error.message);
      throw new UserError('לא ניתן לטעון את שמות הספקים מהפרויקט');
    }
    if (!rows?.length) throw new UserError('הספקים לא נמצאו בפרויקט');
    const hints = new Map<string, string[]>();
    for (const r of rows as { vendor_name: string; description: string | null; mpn: string | null }[]) {
      const h = hints.get(r.vendor_name) ?? [];
      if (h.length < 5 && (r.description || r.mpn)) h.push((r.description || r.mpn)!);
      hints.set(r.vendor_name, h);
    }
    const names = v.vendors.filter((n) => hints.has(n));
    const results = await Promise.all(names.map((n) => lookupSupplier(n, hints.get(n) ?? [])));
    return NextResponse.json({ ok: true, results });
  } catch (e) {
    if (e instanceof z.ZodError) return NextResponse.json({ error: 'בקשה לא תקינה' }, { status: 400 });
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error('supplier lookup', e);
    return NextResponse.json({ error: 'אירעה שגיאה בחיפוש' }, { status: 500 });
  }
}
