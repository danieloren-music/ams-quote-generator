import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { z } from 'zod';
import { NeedsMapping, parseBom, type ParsedItem } from '@/lib/bom-parser';
import { UserError } from '@/lib/action';
import type { ImportSummary } from '@/lib/bom-fields';
import { fetchAllItems } from '@/lib/fetch-all';

export const runtime = 'nodejs';
export const maxDuration = 30;

const mappingSchema = z.object({
  sheet: z.string().min(1).max(100),
  headerRow: z.number().int().min(1).max(200),
  cols: z.record(z.enum(['item', 'qty', 'level', 'desc', 'rev', 'uom', 'mpn', 'mfr', 'vendor', 'parent', 'parent_desc', 'line']), z.number().int().min(1).max(200)),
});

/** הערות אוטומטיות לפריט חדש: חלופות MPN שמופיעות בקובץ (שם הספק נשמר בעמודה נפרדת) */
function autoNotes(i: ParsedItem): string | null {
  const parts: string[] = [];
  const seen = new Set<string>(i.mpn ? [i.mpn.toUpperCase()] : []);
  const alts: string[] = [];
  for (const a of i.alternates) {
    const key = (a.mpn || a.manufacturer).toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    alts.push(a.manufacturer ? `${a.mpn || '?'} (${a.manufacturer})` : a.mpn);
  }
  if (alts.length) parts.push(`חלופות MPN: ${alts.join('; ')}`);
  return parts.length ? parts.join('\n').slice(0, 1000) : null;
}
const MAX = 4 * 1024 * 1024; // מגבלת הגוף של Vercel היא ~4.5MB

function databaseWriteError(context: string, error: { code?: string; message: string }, fallback: string): never {
  console.error(context, error.code, error.message);
  const code = error.code ?? 'unknown';
  if (code === '42703' || code === 'PGRST204' || code === '42P01' || code === 'PGRST205') {
    throw new UserError(`סכמת מסד הנתונים אינה מעודכנת. הריצו את migrations העדכניים ב-Supabase [${code}]`);
  }
  if (code === '42501') {
    throw new UserError(`אין הרשאת כתיבה ב-Supabase (RLS). בדקו את policies וה-migrations [${code}]`);
  }
  throw new UserError(`${fallback} [${code}]`);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'נדרשת התחברות' }, { status: 401 });
  const { data: project, error: projectError } = await supabase.from('projects').select('id').eq('id', id).single();
  if (projectError && projectError.code !== 'PGRST116') {
    console.error('bom project lookup', projectError.code, projectError.message);
    return NextResponse.json({ error: 'לא ניתן לטעון את הפרויקט' }, { status: 500 });
  }
  if (!project) return NextResponse.json({ error: 'פרויקט לא נמצא' }, { status: 404 });

  try {
    const form = await req.formData();
    const file = form.get('file');
    const replace = form.get('replace') === '1';
    const sheet = String(form.get('sheet') ?? 'auto').slice(0, 100) || 'auto';
    const rawMapping = form.get('mapping');
    let mapping: z.infer<typeof mappingSchema> | undefined;
    if (typeof rawMapping === 'string' && rawMapping) {
      try { mapping = mappingSchema.parse(JSON.parse(rawMapping)); } catch { throw new UserError('מיפוי העמודות אינו תקין'); }
    }
    if (!(file instanceof File)) throw new UserError('לא נשלח קובץ');
    if (file.size > MAX) throw new UserError('הקובץ גדול מדי (עד 4MB)');
    const ext = (file.name.split('.').pop() ?? '').toLowerCase();
    if (ext === 'xls') throw new UserError('קובצי Excel ישנים בפורמט .xls אינם נתמכים. שמרו אותם כ-.xlsx או ייצאו כ-CSV');
    if (ext !== 'xlsx' && ext !== 'csv') throw new UserError('יש להעלות קובץ Excel בפורמט .xlsx או קובץ .csv');
    const buf = Buffer.from(await file.arrayBuffer());
    if (ext === 'xlsx' && buf.subarray(0, 2).toString('latin1') !== 'PK') throw new UserError('הקובץ אינו קובץ xlsx תקין');
    if (ext === 'csv' && buf.includes(0)) throw new UserError('הקובץ אינו CSV תקין');

    const result = await parseBom(buf, { sheet, mapping, format: ext });
    const { items, rows } = result;

    // שמירת הקובץ המקורי ב-Storage (נתיב שמתחיל ב-user_id, מוגן ב-RLS)
    const safeName = file.name.replace(/[^\w.\-א-ת ]/g, '_').slice(0, 120);
    const path = `${user.id}/${id}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from('bom-files').upload(path, buf, {
      contentType: ext === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv',
      upsert: false,
    });
    if (up.error) {
      console.error('bom storage upload', up.error.message);
      throw new UserError('שמירת הקובץ נכשלה. בדקו את הרשאות האחסון ב-Supabase');
    }
    const { data: bf, error: bfErr } = await supabase.from('bom_files')
      .insert({ project_id: id, file_name: safeName, storage_path: path, size_bytes: file.size }).select('id').single();
    if (bfErr || !bf) {
      const { error: removeError } = await supabase.storage.from('bom-files').remove([path]);
      if (removeError) console.error('bom storage cleanup', removeError.message);
      if (bfErr) databaseWriteError('bom file record insert', bfErr, 'שמירת רשומת הקובץ נכשלה');
      throw new UserError('שמירת רשומת הקובץ נכשלה');
    }

    const existing = await fetchAllItems<{ id: string; item: string }>(supabase, id, 'id,item');
    const existingByName = new Map(existing.map((e) => [e.item.toUpperCase(), e]));

    const base = (i: (typeof items)[number]) => ({
      project_id: id, bom_file_id: bf.id, row_index: i.row_index, item: i.item, revision: i.revision,
      description: i.description, uom: i.uom, mpn: i.mpn, manufacturer: i.manufacturer, level: i.level,
      total_qty: i.total_qty, occurrences: i.occurrences, is_assembly: i.is_assembly,
      vendor_name: i.vendor ? i.vendor.slice(0, 120) : null,
    });
    const fresh: { row: ReturnType<typeof base>; parsed: (typeof items)[number] }[] = [];
    const known: ReturnType<typeof base>[] = [];
    const keepIds = new Set<string>();
    for (const i of items) {
      const previous = existingByName.get(i.item.toUpperCase());
      const row = { ...base(i), ...(previous ? { item: previous.item } : {}) };
      if (previous) {
        known.push(row);
        keepIds.add(previous.id);
      } else {
        fresh.push({ row, parsed: i });
      }
    }

    if (replace) {
      const replacement = items.map((i) => {
        return {
          ...base(i),
          item: existingByName.get(i.item.toUpperCase())?.item ?? i.item,
          notes: autoNotes(i),
          sourcing: i.is_assembly ? 'not_required' : 'rfq',
          category_id: null,
          category_source: 'none',
          category_confidence: null,
          internal_unit_cost: null,
        };
      });
      for (let k = 0; k < replacement.length; k += 200) {
        const { error } = await supabase.from('bom_items').upsert(replacement.slice(k, k + 200), { onConflict: 'project_id,item' });
        if (error) databaseWriteError('bom replacement upsert', error, 'שמירת הפריטים נכשלה');
      }
      const { error: quotesError } = await supabase.from('quotes').delete().eq('project_id', id);
      if (quotesError) {
        console.error('bom replace quotes', quotesError.code, quotesError.message);
        throw new UserError('הפריטים נשמרו, אך ניקוי הצעות המחיר הקודמות נכשל');
      }
      const { error: linksError } = await supabase.from('rfq_items').delete().eq('project_id', id);
      if (linksError) {
        console.error('bom replace rfq links', linksError.code, linksError.message);
        throw new UserError('הפריטים נשמרו, אך ניקוי קישורי בקשות המחיר נכשל');
      }
      const removeIds = existing.filter((e) => !keepIds.has(e.id)).map((e) => e.id);
      for (let k = 0; k < removeIds.length; k += 100) {
        const { error } = await supabase.from('bom_items').delete().eq('project_id', id).in('id', removeIds.slice(k, k + 100));
        if (error) {
          databaseWriteError('bom replace cleanup', error, 'הפריטים החדשים נשמרו, אך ניקוי הפריטים שהוסרו נכשל');
        }
      }
    } else {
      for (let k = 0; k < fresh.length; k += 200) {
        const { error } = await supabase.from('bom_items').insert(fresh.slice(k, k + 200).map(({ row, parsed }) => ({
          ...row, notes: autoNotes(parsed), sourcing: parsed.is_assembly ? 'not_required' : 'rfq',
        })));
        if (error) databaseWriteError('bom items insert', error, 'שמירת הפריטים נכשלה');
      }
      for (let k = 0; k < known.length; k += 200) {
        const { error } = await supabase.from('bom_items').upsert(known.slice(k, k + 200), { onConflict: 'project_id,item' });
        if (error) databaseWriteError('bom items upsert', error, 'עדכון הפריטים נכשל');
      }
    }
    const savedItems = await fetchAllItems<{ id: string; item: string }>(supabase, id, 'id,item');
    const itemIds = new Map(savedItems.map((item) => [item.item.toUpperCase(), item.id]));
    const occurrenceRows = result.occurrences.map((occurrence) => ({
      project_id: id,
      bom_file_id: bf.id,
      bom_item_id: itemIds.get((occurrence.item ?? occurrence.parent_item ?? '').toUpperCase()) ?? null,
      source_row_index: occurrence.row_index,
      parent_row_index: occurrence.parent_row_index,
      parent_item: occurrence.parent_item,
      parent_description: occurrence.parent_description,
      item: occurrence.item,
      row_type: occurrence.row_type,
      revision: occurrence.revision,
      description: occurrence.description,
      uom: occurrence.uom,
      mpn: occurrence.mpn,
      manufacturer: occurrence.manufacturer,
      vendor_name: occurrence.vendor ? occurrence.vendor.slice(0, 120) : null,
      level: occurrence.level,
      quantity: occurrence.quantity,
      total_qty: occurrence.total_qty,
      is_assembly: occurrence.is_assembly,
    }));
    for (let k = 0; k < occurrenceRows.length; k += 200) {
      const { error } = await supabase.from('bom_occurrences')
        .upsert(occurrenceRows.slice(k, k + 200), { onConflict: 'bom_file_id,source_row_index' });
      if (error) databaseWriteError('bom occurrence upsert', error, 'שמירת שורות עץ המוצר נכשלה');
    }
    if (replace) {
      const { error } = await supabase.from('bom_occurrences').delete().eq('project_id', id).neq('bom_file_id', bf.id);
      if (error) databaseWriteError('bom occurrence replacement cleanup', error, 'ניקוי שורות ה-BOM הקודמות נכשל');
    }
    const summary: ImportSummary = {
      sheet: result.sheet, rows, source_rows: result.sourceRows, unique_items: items.length,
      added: fresh.length, updated: known.length,
      detected: result.detected.map((d) => ({ field: d.field, header: d.header, column: String(d.column) })),
      warnings: result.warnings, skippedSheets: result.skippedSheets,
    };
    return NextResponse.json({ ok: true, ...summary });
  } catch (e) {
    if (e instanceof NeedsMapping) return NextResponse.json({ error: e.message, needsMapping: e.payload }, { status: 422 });
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error('bom upload', e);
    return NextResponse.json({ error: 'אירעה שגיאה בעיבוד הקובץ' }, { status: 500 });
  }
}
