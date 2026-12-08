'use client';

import { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Pencil, Plus, Search, Trash2, UploadCloud, X } from 'lucide-react';
import ConfirmDelete from '@/components/ConfirmDelete';
import Modal from '@/components/Modal';
import { Badge, Empty } from '@/components/ui';
import { useAction } from '@/components/useAction';
import { toast } from '@/lib/toast';
import { beginActivity } from '@/lib/activity';
import { cn, dateHe, num } from '@/lib/format';
import { SOURCING_LABELS, type BomItem, type BomOccurrence, type Category, type Sourcing } from '@/lib/types';
import { FIELD_LABELS, colLetter, type ImportSummary, type MappingInput, type MappingRequest } from '@/lib/bom-fields';
import { deleteBomFile, deleteItems, getBomFileUrl, saveItem } from '../bom-actions';
import MappingModal from './MappingModal';

type F = { id: string; file_name: string; size_bytes: number | null; created_at: string };

export default function SpecClient({ projectId, items, occurrences, files, categories }: { projectId: string; items: BomItem[]; occurrences: BomOccurrence[]; files: F[]; categories: Category[] }) {
  const { run, pending, router } = useAction();
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<BomItem> | null>(null);
  const [del, setDel] = useState<BomItem | null>(null);
  const [delFile, setDelFile] = useState<F | null>(null);
  const [confirmReplace, setConfirmReplace] = useState<File | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [delSel, setDelSel] = useState(false);
  const [limit, setLimit] = useState(150);
  const [sheetMode, setSheetMode] = useState<'auto' | 'all'>('auto');
  const [bomView, setBomView] = useState<'tree' | 'items'>('tree');
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [mapReq, setMapReq] = useState<{ req: MappingRequest; file: File; repl: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const cat = (id: string | null) => categories.find((c) => c.id === id);

  async function upload(file: File, repl: boolean, mapping?: MappingInput) {
    const finishActivity = beginActivity();
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (repl) fd.append('replace', '1');
      fd.append('sheet', sheetMode);
      if (mapping) fd.append('mapping', JSON.stringify(mapping));
      const res = await fetch(`/api/projects/${projectId}/bom`, { method: 'POST', body: fd });
      const j = await res.json().catch(() => ({}));
      if (res.status === 422 && j.needsMapping) {
        setMapReq({ req: j.needsMapping as MappingRequest, file, repl });
        return;
      }
      if (!res.ok) throw new Error(j.error || 'ההעלאה נכשלה');
      setMapReq(null);
      setSel(new Set());
      setSummary(j as ImportSummary);
      toast(`נשמרו ${j.source_rows} שורות מקור, כולל מופעים חוזרים${j.added ? ` · ${j.added} מק"טים חדשים` : ''}`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      finishActivity();
      setBusy(false);
      setReplace(false);
    }
  }
  const onFile = (f?: File | null) => {
    if (!f) return;
    if (replace && items.length) setConfirmReplace(f);
    else upload(f, replace);
  };

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? items.filter((i) => `${i.item} ${i.description ?? ''} ${i.mpn ?? ''} ${i.manufacturer ?? ''} ${i.vendor_name ?? ''}`.toLowerCase().includes(t)) : items;
  }, [items, q]);
  const shown = list.slice(0, limit); // רינדור חלקי: BOM של אלפי שורות נשאר מהיר
  const allFilteredSelected = list.length > 0 && list.every((i) => sel.has(i.id));
  const toggleAll = () => setSel(allFilteredSelected ? new Set() : new Set(list.map((i) => i.id)));
  const toggleOne = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const hasVendors = useMemo(() => items.some((i) => i.vendor_name), [items]);
  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const showTree = bomView === 'tree' && occurrences.length > 0;

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); }}
          onClick={() => input.current?.click()}
          role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
          className={cn('flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-colors', drag ? 'border-brand bg-brand-soft' : 'border-line hover:bg-paper')}>
          <UploadCloud size={36} className="text-brand" />
          <p className="mt-3 font-medium">{busy ? 'מעבד את הקובץ…' : 'גררו לכאן קובץ BOM (Excel) או לחצו לבחירה'}</p>
          <p className="mt-1 text-xs text-ink/50">.xlsx או .csv עד 4MB · קובצי .xls ישנים יש לשמור מחדש · הקובץ נשמר בענן והעמודות מזוהות אוטומטית</p>
          <input ref={input} type="file" accept=".xlsx,.csv,.xls" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink/70">
          גיליונות בקובץ:
          <select className="input w-auto py-1" value={sheetMode} onChange={(e) => setSheetMode(e.target.value as 'auto' | 'all')}>
            <option value="auto">אוטומטי (הגיליון עם הכי הרבה שורות)</option>
            <option value="all">איחוד כל הגיליונות</option>
          </select>
        </label>
        {summary && <ImportReport s={summary} onClose={() => setSummary(null)} />}
        {items.length > 0 && (
          <label className="mt-3 flex items-center gap-2 text-sm text-ink/70">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            החלפת כל הפריטים הקיימים בקובץ החדש (ברירת מחדל: מיזוג, שמירת קטגוריות ועלויות)
          </label>
        )}
        {files.length > 0 && (
          <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
            {files.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2"><FileSpreadsheet size={16} className="shrink-0 text-green-700" /><span className="truncate">{f.file_name}</span>
                  <span className="text-xs text-ink/50">{dateHe(f.created_at)}</span></span>
                <span className="flex">
                  <button className="icon-btn" aria-label="הורדה" onClick={() => run(() => getBomFileUrl(projectId, f.id), { refresh: false, onDone: (u) => u && window.open(u, '_blank', 'noopener') })}><Download size={15} /></button>
                  <button className="icon-btn hover:text-red-600" aria-label="מחיקה" onClick={() => setDelFile(f)}><Trash2 size={15} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="me-auto font-semibold">
            {showTree ? 'עץ המוצר' : 'מק"טים מאוחדים'}
            <span className="text-sm font-normal text-ink/50">({showTree ? occurrences.length : items.length})</span>
          </h2>
          {occurrences.length > 0 && (
            <div className="flex overflow-hidden rounded-lg border border-line">
              <button className={cn('px-3 py-2 text-sm', showTree ? 'bg-brand text-white' : 'bg-white')} onClick={() => setBomView('tree')}>עץ מוצר</button>
              <button className={cn('px-3 py-2 text-sm', !showTree ? 'bg-brand text-white' : 'bg-white')} onClick={() => setBomView('items')}>מק"טים מאוחדים</button>
            </div>
          )}
          <div className="relative min-w-52">
            <Search size={16} className="absolute start-3 top-2.5 text-ink/40" />
            <input className="input ps-9" placeholder="חיפוש…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="btn" onClick={() => setEdit({ total_qty: 1, sourcing: 'rfq' })}><Plus size={16} /> פריט חדש</button>
        </div>
        {showTree ? (
          <ProductTree occurrences={occurrences} itemsById={itemsById} />
        ) : <>
        {sel.size > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-brand/30 bg-brand-soft px-3 py-2 text-sm">
            <b>{sel.size} פריטים נבחרו</b>
            {sel.size < items.length && <button className="text-brand underline" onClick={() => setSel(new Set(items.map((i) => i.id)))}>בחירת כל {items.length} הפריטים</button>}
            <span className="ms-auto flex gap-2">
              <button className="btn-ghost btn-sm" onClick={() => setSel(new Set())}>ניקוי בחירה</button>
              <button className="btn-danger btn-sm" onClick={() => setDelSel(true)}><Trash2 size={14} /> מחיקת הנבחרים</button>
            </span>
          </div>
        )}
        {!items.length ? <Empty title="עדיין לא הועלה BOM" hint="גררו קובץ Excel למעלה, או הוסיפו פריטים ידנית" /> : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="border-b border-line bg-paper/60"><tr>
                <th className="th w-8"><input type="checkbox" aria-label="בחירת כל הפריטים המוצגים" checked={allFilteredSelected} onChange={toggleAll} /></th>
                {['מק"ט', 'Rev', 'תיאור', 'MPN / יצרן', ...(hasVendors ? ['ספק בקובץ'] : []), 'כמות', 'רמה', 'קטגוריה', 'מקור', ''].map((h) => <th key={h} className="th">{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-line">
                {shown.map((i) => (
                  <tr key={i.id} className={cn('hover:bg-paper/40', sel.has(i.id) && 'bg-brand-soft/40')}>
                    <td className="td"><input type="checkbox" aria-label={`בחירת ${i.item}`} checked={sel.has(i.id)} onChange={() => toggleOne(i.id)} /></td>
                    <td className="td font-medium" dir="ltr">{i.item}{i.is_assembly && <Badge tone="blue"> הרכבה</Badge>}</td>
                    <td className="td text-ink/60" dir="ltr">{i.revision}</td>
                    <td className="td max-w-xs truncate" title={i.description ?? ''} dir="ltr">{i.description}</td>
                    <td className="td text-xs text-ink/60" dir="ltr">{[i.mpn, i.manufacturer].filter(Boolean).join(' · ')}</td>
                    {hasVendors && <td className="td text-xs" dir="ltr">{i.vendor_name}</td>}
                    <td className="td">{num(i.total_qty)}</td>
                    <td className="td text-ink/60">{i.level}</td>
                    <td className="td">{cat(i.category_id) ? <Badge color={cat(i.category_id)!.color}>{cat(i.category_id)!.name}</Badge> : <span className="text-xs text-ink/40">—</span>}</td>
                    <td className="td text-xs">{SOURCING_LABELS[i.sourcing]}</td>
                    <td className="td whitespace-nowrap">
                      <button className="icon-btn" aria-label="עריכה" onClick={() => setEdit(i)}><Pencil size={15} /></button>
                      <button className="icon-btn hover:text-red-600" aria-label="מחיקה" onClick={() => setDel(i)}><Trash2 size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length > shown.length && (
              <div className="flex items-center justify-center gap-3 border-t border-line p-3 text-sm text-ink/60">
                מוצגים {shown.length} מתוך {list.length}
                <button className="btn-ghost btn-sm" onClick={() => setLimit(limit + 300)}>הצג עוד</button>
                <button className="btn-ghost btn-sm" onClick={() => setLimit(100000)}>הצג הכל</button>
              </div>
            )}
          </div>
        )}
        </>}
      </section>

      {mapReq && (
        <MappingModal req={mapReq.req} busy={busy} onClose={() => setMapReq(null)}
          onConfirm={(m) => upload(mapReq.file, mapReq.repl, m)} />
      )}
      {edit && <ItemModal projectId={projectId} init={edit} categories={categories} onClose={() => setEdit(null)} />}
      <ConfirmDelete open={!!del} onClose={() => setDel(null)} busy={pending} phrase={del?.item ?? ''} title="מחיקת פריט"
        description="הפריט והצעות המחיר שלו יימחקו."
        onConfirm={() => run(() => deleteItems(projectId, [del!.id]), { ok: 'הפריט נמחק', onDone: () => { setSel((s) => { const n = new Set(s); n.delete(del!.id); return n; }); setDel(null); } })} />
      <ConfirmDelete open={delSel} onClose={() => setDelSel(false)} busy={pending} phrase="מחיקה" title={`מחיקת ${sel.size} פריטים`}
        description={sel.size === items.length ? 'כל פריטי ה-BOM של הפרויקט יימחקו, יחד עם הצעות המחיר שלהם. אחר כך אפשר להעלות קובץ חדש.' : 'הפריטים שנבחרו והצעות המחיר שלהם יימחקו.'}
        onConfirm={() => run(() => deleteItems(projectId, [...sel]), { ok: 'הפריטים נמחקו', onDone: () => { setDelSel(false); setSel(new Set()); } })} />
      <ConfirmDelete open={!!delFile} onClose={() => setDelFile(null)} busy={pending} phrase={delFile?.file_name ?? ''} title="מחיקת קובץ"
        description="הקובץ יימחק מהאחסון. הפריטים שכבר נקלטו יישארו."
        onConfirm={() => run(() => deleteBomFile(projectId, delFile!.id), { ok: 'הקובץ נמחק', onDone: () => setDelFile(null) })} />
      <ConfirmDelete open={!!confirmReplace} onClose={() => setConfirmReplace(null)} phrase="החלפה" title="החלפת כל הפריטים"
        description="כל הפריטים הקיימים, כולל קטגוריות, עלויות והצעות מחיר, יימחקו ויוחלפו בתוכן הקובץ החדש."
        onConfirm={() => { const f = confirmReplace!; setConfirmReplace(null); upload(f, true); }} />
    </div>
  );
}

function ProductTree({ occurrences, itemsById }: { occurrences: BomOccurrence[]; itemsById: Map<string, BomItem> }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[1050px]">
        <thead className="border-b border-line bg-paper/60">
          <tr>{['מק"ט / חלופה', 'תיאור', 'רמה', 'פריט אב', 'כמות בשורה', 'כמות מצטברת', 'יחידה', 'MPN / יצרן', 'ספק בקובץ'].map((h) => <th key={h} className="th">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {occurrences.map((row) => {
            const linked = row.bom_item_id ? itemsById.get(row.bom_item_id) : undefined;
            const label = row.item ?? (row.row_type === 'alternate' ? row.mpn ?? 'חלופה ללא מק"ט' : 'שורה ללא מק"ט');
            return (
              <tr key={row.id} className={cn(row.row_type === 'alternate' && 'bg-paper/50 text-ink/70', row.row_type === 'unmapped' && 'bg-amber-50/50')}>
                <td className="td font-medium" dir="ltr">
                  <span style={{ display: 'inline-block', paddingInlineStart: `${Math.min(Math.max((row.level ?? 1) - 1, 0), 12) * 16}px` }}>
                    {label}{linked?.is_assembly && <Badge tone="blue"> הרכבה</Badge>}
                  </span>
                </td>
                <td className="td max-w-sm truncate" dir="ltr" title={row.description ?? row.parent_description ?? ''}>{row.description ?? (row.row_type === 'alternate' ? 'חלופה למק"ט שמעליה' : '')}</td>
                <td className="td">{row.level ?? '—'}</td>
                <td className="td" dir="ltr" title={row.parent_description ?? ''}>{row.parent_item ?? '—'}</td>
                <td className="td">{row.quantity == null ? '—' : num(row.quantity)}</td>
                <td className="td">{row.total_qty == null ? '—' : num(row.total_qty)}</td>
                <td className="td">{row.uom ?? '—'}</td>
                <td className="td text-xs" dir="ltr">{[row.mpn, row.manufacturer].filter(Boolean).join(' · ') || '—'}</td>
                <td className="td text-xs">{row.vendor_name ?? '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ImportReport({ s, onClose }: { s: ImportSummary; onClose: () => void }) {
  return (
    <div className="mt-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
      <div className="flex items-start gap-2">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium">
            נקלט מהגיליון "{s.sheet}": נשמרו {s.source_rows} שורות מקור ({s.rows} שורות פריטי BOM), עם {s.unique_items} מק"טים ייחודיים.
            {s.added ? ` ${s.added} חדשים` : ''}{s.updated ? `, ${s.updated} עודכנו` : ''}
          </p>
          <p className="text-xs text-green-800/80">
            עמודות שזוהו: {s.detected.map((d) => `${FIELD_LABELS[d.field]} ← ${d.header || colLetter(Number(d.column))}`).join(' · ')}
          </p>
          {s.skippedSheets.length > 0 && <p className="text-xs text-green-800/80">גיליונות שלא נקלטו: {s.skippedSheets.join(', ')}</p>}
          {s.warnings.map((w) => <p key={w} className="text-xs text-amber-800">⚠ {w}</p>)}
        </div>
        <button className="icon-btn h-6 w-6" onClick={onClose} aria-label="סגירה"><X size={14} /></button>
      </div>
    </div>
  );
}

function ItemModal({ projectId, init, categories, onClose }: { projectId: string; init: Partial<BomItem>; categories: Category[]; onClose: () => void }) {
  const [f, setF] = useState({
    item: init.item ?? '', revision: init.revision ?? '', description: init.description ?? '', mpn: init.mpn ?? '', manufacturer: init.manufacturer ?? '', vendor_name: init.vendor_name ?? '',
    total_qty: String(init.total_qty ?? 1), category_id: init.category_id ?? '', sourcing: (init.sourcing ?? 'rfq') as Sourcing,
    internal_unit_cost: init.internal_unit_cost == null ? '' : String(init.internal_unit_cost), notes: init.notes ?? '',
  });
  const { run, pending } = useAction();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const qty = Number(f.total_qty);
  const ok = f.item.trim() && Number.isFinite(qty) && qty >= 0;
  return (
    <Modal open onClose={onClose} title={init.id ? 'עריכת פריט' : 'פריט חדש'} size="lg"
      footer={<><button className="btn-ghost" onClick={onClose}>ביטול</button>
        <button className="btn" disabled={pending || !ok} onClick={() => run(() => saveItem(projectId, {
          id: init.id, item: f.item, revision: f.revision || null, description: f.description || null, mpn: f.mpn || null, manufacturer: f.manufacturer || null, vendor_name: f.vendor_name || null,
          total_qty: qty, category_id: f.category_id || null, sourcing: f.sourcing,
          internal_unit_cost: f.internal_unit_cost === '' ? null : Number(f.internal_unit_cost), notes: f.notes || null,
        }), { ok: 'נשמר', onDone: onClose })}>שמירה</button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="i1">מק"ט</label><input id="i1" className="input" dir="ltr" value={f.item} onChange={set('item')} autoFocus /></div>
        <div><label className="label" htmlFor="i2">Rev</label><input id="i2" className="input" dir="ltr" value={f.revision} onChange={set('revision')} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="i3">תיאור</label><input id="i3" className="input" dir="ltr" value={f.description} onChange={set('description')} /></div>
        <div><label className="label" htmlFor="i4">MPN</label><input id="i4" className="input" dir="ltr" value={f.mpn} onChange={set('mpn')} /></div>
        <div><label className="label" htmlFor="i5">יצרן</label><input id="i5" className="input" dir="ltr" value={f.manufacturer} onChange={set('manufacturer')} /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="i11">ספק (אם ידוע, משמש לשליחה לפי ספק)</label><input id="i11" className="input" value={f.vendor_name} onChange={set('vendor_name')} /></div>
        <div><label className="label" htmlFor="i6">כמות למערכת</label><input id="i6" type="number" min={0} step="any" className="input" dir="ltr" value={f.total_qty} onChange={set('total_qty')} /></div>
        <div>
          <label className="label" htmlFor="i7">קטגוריה</label>
          <select id="i7" className="input" value={f.category_id} onChange={set('category_id')}>
            <option value="">ללא קטגוריה</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="i8">מקור אספקה</label>
          <select id="i8" className="input" value={f.sourcing} onChange={set('sourcing')}>
            {Object.entries(SOURCING_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {(f.sourcing === 'stock' || f.sourcing === 'internal') && (
          <div><label className="label" htmlFor="i9">עלות פנימית ליחידה ($)</label><input id="i9" type="number" min={0} step="any" className="input" dir="ltr" value={f.internal_unit_cost} onChange={set('internal_unit_cost')} /></div>
        )}
        <div className="sm:col-span-2"><label className="label" htmlFor="i10">הערות</label><textarea id="i10" rows={2} className="input" value={f.notes} onChange={set('notes')} /></div>
      </div>
    </Modal>
  );
}
