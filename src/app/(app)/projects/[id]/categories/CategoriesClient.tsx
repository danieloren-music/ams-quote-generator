'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import ExcelJS from 'exceljs';
import { AlertTriangle, Download, FileSpreadsheet, LayoutGrid, List, Plus, RefreshCw, Search, Sparkles } from 'lucide-react';
import Modal from '@/components/Modal';
import { Badge, Empty } from '@/components/ui';
import { useAction } from '@/components/useAction';
import { saveCategory } from '@/app/(app)/suppliers/actions';
import { downloadCsv } from '@/lib/csv';
import { cn, num } from '@/lib/format';
import { toast } from '@/lib/toast';
import { beginActivity } from '@/lib/activity';
import type { BomItem, BomOccurrence, Category } from '@/lib/types';
import { resetAiCategories, setItemsCategory } from '../bom-actions';

const LOW = 0.7;

export default function CategoriesClient({ projectId, items, occurrences, categories }: { projectId: string; items: BomItem[]; occurrences: BomOccurrence[]; categories: Category[] }) {
  const { run, pending, router } = useAction();
  const [view, setView] = useState<'board' | 'list' | 'tree'>(occurrences.length ? 'tree' : 'list');
  const [limit, setLimit] = useState(200);
  const [q, setQ] = useState('');
  const [onlyReview, setOnlyReview] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [newCat, setNewCat] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const itemMap = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const uncategorized = items.filter((i) => !i.category_id);
  const pendingAi = items.filter((i) => !i.category_id && i.category_source === 'none').length;
  const needsReview = (i: BomItem) => !i.category_id || (i.category_source === 'ai' && (i.category_confidence ?? 1) < LOW);

  const visible = items.filter((i) =>
    (!q || `${i.item} ${i.description ?? ''}`.toLowerCase().includes(q.toLowerCase())) && (!onlyReview || needsReview(i)));
  const visibleOccurrences = occurrences.filter((row) => {
    const linked = row.bom_item_id ? itemMap.get(row.bom_item_id) : undefined;
    return (!q || `${row.item ?? ''} ${row.description ?? ''} ${row.mpn ?? ''} ${row.parent_item ?? ''}`.toLowerCase().includes(q.toLowerCase()))
      && (!onlyReview || !linked || needsReview(linked));
  });

  async function runAi() {
    const finishActivity = beginActivity();
    setProgress({ done: 0, total: pendingAi });
    try {
      let remaining = pendingAi;
      let guard = 0;
      while (remaining > 0 && guard++ < 200) {
        const res = await fetch(`/api/projects/${projectId}/categorize`, { method: 'POST' });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || 'הסיווג נכשל');
        remaining = j.remaining;
        setProgress({ done: pendingAi - remaining, total: pendingAi });
        if (!j.processed) break;
      }
      if (remaining > 0) throw new Error(`הסיווג לא הושלם. נותרו ${remaining} פריטים לסיווג; נסו שוב.`);
      toast('הסיווג הושלם. כדאי לעבור על פריטים שסומנו לבדיקה');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      finishActivity();
      setProgress(null);
      router.refresh();
    }
  }

  const assign = (ids: string[], categoryId: string | null) => run(() => setItemsCategory(projectId, ids, categoryId), { onDone: () => setSel(new Set()) });

  const exportRows = (): unknown[][] => {
    const header = ['קטגוריה', 'סוג שורה', 'מק"ט', 'תיאור', 'Rev', 'Level', 'פריט אב', 'כמות בשורה', 'כמות מצטברת', 'יחידה', 'MPN', 'יצרן', 'ספק', 'מקור סיווג', 'ביטחון'];
    const sourceRows = occurrences.length
      ? occurrences.map((row) => {
        const linked = row.bom_item_id ? itemMap.get(row.bom_item_id) : undefined;
        const category = linked?.category_id ? catMap.get(linked.category_id) : undefined;
        return [
          category?.name ?? 'ללא קטגוריה', row.row_type === 'item' ? 'פריט' : row.row_type === 'alternate' ? 'חלופה' : 'ללא מק"ט',
          row.item ?? row.mpn ?? '', row.description ?? '', linked?.revision ?? row.revision ?? '',
          row.level ?? '', row.parent_item ?? '', row.quantity ?? '',
          row.row_type === 'item' ? row.total_qty ?? linked?.total_qty ?? '' : '',
          row.uom ?? linked?.uom ?? '', row.mpn ?? linked?.mpn ?? '', row.manufacturer ?? linked?.manufacturer ?? '',
          row.vendor_name ?? linked?.vendor_name ?? '', linked?.category_source ?? 'none',
          linked?.category_confidence == null ? '' : `${Math.round(linked.category_confidence * 100)}%`,
        ];
      })
      : items.map((item) => {
        const category = item.category_id ? catMap.get(item.category_id) : undefined;
        return [
          category?.name ?? 'ללא קטגוריה', 'פריט', item.item, item.description ?? '', item.revision ?? '',
          item.level, '', '', item.total_qty, item.uom ?? '', item.mpn ?? '', item.manufacturer ?? '',
          item.vendor_name ?? '', item.category_source, item.category_confidence == null ? '' : `${Math.round(item.category_confidence * 100)}%`,
        ];
      });
    return [header, ...sourceRows];
  };

  const exportCsv = () => downloadCsv('categories.csv', exportRows());

  async function exportStyledExcel() {
    try {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'AMS RFQ';
      const sheet = workbook.addWorksheet('חלוקת קטגוריות', {
        views: [{ state: 'frozen', ySplit: 1, rightToLeft: true }],
      });
      const rows = exportRows();
      sheet.addRows(rows);
      sheet.columns = [
        { width: 28 }, { width: 14 }, { width: 22 }, { width: 42 }, { width: 12 },
        { width: 10 }, { width: 22 }, { width: 16 }, { width: 18 }, { width: 12 },
        { width: 22 }, { width: 24 }, { width: 26 }, { width: 16 }, { width: 12 },
      ];
      sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: rows[0].length } };
      sheet.getRow(1).height = 30;
      sheet.getRow(1).eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102D44' } };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      });
      for (let index = 2; index <= sheet.rowCount; index++) {
        const row = sheet.getRow(index);
        const category = categories.find((entry) => entry.name === row.getCell(1).text);
        const hex = category?.color.slice(1) ?? '64748B';
        const [red, green, blue] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
        const brightness = (red * 299 + green * 587 + blue * 114) / 1000;
        row.height = 24;
        row.eachCell((cell) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: index % 2 ? 'FFF3F7FA' : 'FFFFFFFF' } };
          cell.font = { color: { argb: 'FF23384D' }, size: 10 };
          cell.alignment = { vertical: 'middle', wrapText: true };
          cell.border = { bottom: { style: 'hair', color: { argb: 'FFDCE5EC' } } };
        });
        row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${hex}` } };
        row.getCell(1).font = { bold: true, color: { argb: brightness > 155 ? 'FF102D44' : 'FFFFFFFF' }, size: 10 };
      }
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([new Uint8Array(buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'categories.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('category Excel export failed', error);
      toast('ייצוא Excel נכשל. נסו שוב.', 'error');
    }
  }

  if (!items.length) return <Empty title="אין פריטים לסיווג" hint="העלו קודם BOM בלשונית 'מפרט טכני'"><Link href={`/projects/${projectId}/spec`} className="btn">למפרט הטכני</Link></Empty>;

  const columns = [
    ...(uncategorized.length ? [{ id: null as string | null, name: 'ללא קטגוריה', color: '#94a3b8' }] : []),
    ...categories.filter((c) => showEmpty || items.some((i) => i.category_id === c.id)).map((c) => ({ id: c.id as string | null, name: c.name, color: c.color })),
  ];

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <button className="btn" disabled={!!progress || pendingAi === 0} onClick={runAi}>
          <Sparkles size={16} /> {progress ? `מסווג… ${progress.done}/${progress.total}` : pendingAi ? `סיווג אוטומטי (${pendingAi})` : 'הכל סווג'}
        </button>
        <button className="btn-ghost" disabled={pending || !!progress} onClick={() => run(() => resetAiCategories(projectId), { ok: 'סיווגי ה-AI אופסו (שיוכים ידניים נשמרו)' })} title="מאפס רק שיוכים של ה-AI"><RefreshCw size={15} /> סיווג מחדש</button>
        <div className="relative min-w-44 flex-1">
          <Search size={16} className="absolute start-3 top-2.5 text-ink/40" />
          <input className="input ps-9" placeholder="חיפוש…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} /> לבדיקה בלבד</label>
        <div className="flex overflow-hidden rounded-lg border border-line">
          <button className={cn('flex items-center gap-1.5 px-3 py-2 text-sm', view === 'list' ? 'bg-brand text-white' : 'bg-white')} onClick={() => setView('list')} aria-label="תצוגת רשימה"><List size={16} /> רשימה</button>
          <button className={cn('flex items-center gap-1.5 px-3 py-2 text-sm', view === 'board' ? 'bg-brand text-white' : 'bg-white')} onClick={() => setView('board')} aria-label="תצוגת לוח (גרירה)"><LayoutGrid size={16} /> לוח</button>
          {occurrences.length > 0 && <button className={cn('px-3 py-2 text-sm', view === 'tree' ? 'bg-brand text-white' : 'bg-white')} onClick={() => setView('tree')}>עץ מוצר</button>}
        </div>
        <button className="btn-ghost" onClick={() => setNewCat(true)}><Plus size={15} /> קטגוריה</button>
        <button className="btn-ghost" onClick={exportCsv}><Download size={15} /> CSV</button>
        <button className="btn-ghost" onClick={() => void exportStyledExcel()}><FileSpreadsheet size={15} /> Excel מעוצב</button>
      </div>

      {view === 'tree' ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[1200px]">
            <thead className="border-b border-line bg-paper/60"><tr>
              {['מק"ט / חלופה', 'תיאור', 'Rev', 'רמה', 'פריט אב', 'כמות בשורה', 'כמות מצטברת', 'MPN / יצרן', 'קטגוריה', 'ביטחון'].map((h) => <th key={h} className="th">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {visibleOccurrences.slice(0, limit).map((row) => {
                const linked = row.bom_item_id ? itemMap.get(row.bom_item_id) : undefined;
                const category = linked?.category_id ? catMap.get(linked.category_id) : undefined;
                return (
                  <tr key={row.id} className={cn(row.row_type === 'alternate' && 'bg-paper/50', (linked ? needsReview(linked) : row.row_type === 'unmapped') && 'bg-amber-50/40')}>
                    <td className="td font-medium" dir="ltr">
                      <span style={{ display: 'inline-block', paddingInlineStart: `${Math.min(Math.max((row.level ?? 1) - 1, 0), 12) * 16}px` }}>
                        {row.item ?? row.mpn ?? 'שורה ללא מק"ט'}
                      </span>
                    </td>
                    <td className="td max-w-sm truncate" dir="ltr" title={row.description ?? ''}>{row.description ?? (row.row_type === 'alternate' ? 'חלופה למק"ט שמעליה' : '')}</td>
                    <td className="td" dir="ltr">{row.revision ?? linked?.revision ?? '—'}</td>
                    <td className="td">{row.level ?? '—'}</td>
                    <td className="td" dir="ltr">{row.parent_item ?? '—'}</td>
                    <td className="td">{row.quantity == null ? '—' : num(row.quantity)}</td>
                    <td className="td">{row.total_qty == null ? '—' : num(row.total_qty)}</td>
                    <td className="td text-xs" dir="ltr">{[row.mpn, row.manufacturer].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="td">{category ? <Badge color={category.color}>{category.name}</Badge> : '—'}</td>
                    <td className="td">{linked?.category_confidence == null ? '—' : `${Math.round(linked.category_confidence * 100)}%`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visibleOccurrences.length > limit && <div className="border-t border-line p-3 text-center text-sm text-ink/60">מוצגים {limit} מתוך {visibleOccurrences.length}<button className="btn-ghost btn-sm ms-3" onClick={() => setLimit(limit + 300)}>הצג עוד</button><button className="btn-ghost btn-sm ms-2" onClick={() => setLimit(100000)}>הצג הכל</button></div>}
        </div>
      ) : view === 'board' ? (
        <>
          <label className="flex items-center gap-1.5 text-xs text-ink/60"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> הצג גם קטגוריות ריקות (כדי לגרור אליהן)</label>
          <div className="flex gap-3 overflow-x-auto pb-3">
            {columns.map((col) => {
              const colItems = visible.filter((i) => (i.category_id ?? null) === col.id);
              return (
                <div key={col.id ?? 'none'} className="w-64 shrink-0 rounded-xl bg-paper p-2"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => { if (dragId) { const it = items.find((x) => x.id === dragId); if (it && (it.category_id ?? null) !== col.id) assign([dragId], col.id); setDragId(null); } }}>
                  <div className="mb-2 flex items-center gap-2 px-1.5 text-sm font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: col.color }} />
                    <span className="truncate">{col.name}</span>
                    <span className="ms-auto text-xs font-normal text-ink/50">{colItems.length}</span>
                  </div>
                  <div className="max-h-[60vh] space-y-2 overflow-y-auto pe-0.5">
                    {colItems.slice(0, 100).map((i) => <ItemCard key={i.id} i={i} dragging={dragId === i.id} review={needsReview(i) && !!i.category_id} onDragStart={() => setDragId(i.id)} onDragEnd={() => setDragId(null)} />)}
                    {colItems.length > 100 && <p className="px-2 py-2 text-center text-xs text-ink/50">ועוד {colItems.length - 100} פריטים. השתמשו בחיפוש או בתצוגת הרשימה</p>}
                    {!colItems.length && <p className="px-2 py-4 text-center text-xs text-ink/40">גררו לכאן פריטים</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="card overflow-x-auto">
          {sel.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-brand-soft px-3 py-2 text-sm">
              <b>{sel.size} נבחרו</b>
              <select className="input w-auto" defaultValue="" onChange={(e) => e.target.value && assign([...sel], e.target.value === '__none' ? null : e.target.value)} aria-label="שיוך קבוצתי">
                <option value="" disabled>שייך לקטגוריה…</option>
                <option value="__none">ללא קטגוריה</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button className="btn-ghost btn-sm" onClick={() => setSel(new Set())}>ניקוי בחירה</button>
            </div>
          )}
          <table className="w-full min-w-[1400px]">
            <thead className="border-b border-line bg-paper/60"><tr>
              <th className="th w-8"><input type="checkbox" aria-label="בחר הכל" checked={visible.length > 0 && visible.every((i) => sel.has(i.id))} onChange={(e) => setSel(e.target.checked ? new Set(visible.map((i) => i.id)) : new Set())} /></th>
              {['מק"ט', 'תיאור', 'Rev', 'Level', 'MPN', 'יצרן', 'כמות', 'מופעים', 'קטגוריה', 'ביטחון'].map((h) => <th key={h} className="th">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {visible.slice(0, limit).map((i) => (
                <tr key={i.id} className={cn(needsReview(i) && 'bg-amber-50/40')}>
                  <td className="td"><input type="checkbox" aria-label="בחירה" checked={sel.has(i.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(i.id) : n.delete(i.id); setSel(n); }} /></td>
                  <td className="td font-medium" dir="ltr">{i.item}</td>
                  <td className="td max-w-sm truncate" dir="ltr" title={i.description ?? ''}>{i.description}</td>
                  <td className="td" dir="ltr">{i.revision ?? '—'}</td>
                  <td className="td">{i.level}</td>
                  <td className="td text-xs" dir="ltr">{i.mpn ?? '—'}</td>
                  <td className="td text-xs" dir="ltr">{i.manufacturer ?? '—'}</td>
                  <td className="td">{num(i.total_qty)}</td>
                  <td className="td">{i.occurrences}</td>
                  <td className="td">
                    <select className="input py-1" value={i.category_id ?? ''} aria-label="קטגוריה"
                      onChange={(e) => assign([i.id], e.target.value || null)}>
                      <option value="">ללא קטגוריה</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </td>
                  <td className="td">{i.category_source === 'manual' ? <Badge tone="green">ידני</Badge> : i.category_confidence != null && i.category_id ? <Badge tone={i.category_confidence < LOW ? 'amber' : 'brand'}>{Math.round(i.category_confidence * 100)}%</Badge> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length > limit && (
            <div className="flex items-center justify-center gap-3 border-t border-line p-3 text-sm text-ink/60">
              מוצגים {limit} מתוך {visible.length}
              <button className="btn-ghost btn-sm" onClick={() => setLimit(limit + 300)}>הצג עוד</button>
              <button className="btn-ghost btn-sm" onClick={() => setLimit(100000)}>הצג הכל</button>
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-ink/50">שיוך ידני נשמר גם בסיווג מחדש. קטגוריות שמוגדרות כ"לא דורשות הצעת מחיר" (כמו מסמכים והרכבות) מסומנות אוטומטית כך ולא יישלחו לספקים.</p>
      {newCat && <NewCategory onClose={() => setNewCat(false)} />}
    </div>
  );
}

function NewCategory({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const { run, pending } = useAction();
  return (
    <Modal open onClose={onClose} title="קטגוריה חדשה" size="sm"
      footer={<><button className="btn-ghost" onClick={onClose}>ביטול</button>
        <button className="btn" disabled={pending || !name.trim()} onClick={() => run(() => saveCategory({ name, color: '#0f7a89', requires_rfq: true, burden_group: null }), { ok: 'הקטגוריה נוספה', onDone: onClose })}>הוספה</button></>}>
      <label className="label" htmlFor="nc">שם הקטגוריה</label>
      <input id="nc" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <p className="mt-2 text-xs text-ink/50">אפשר להגדיר צבע וקבוצת Burden בעמוד "ספקים וקטגוריות".</p>
    </Modal>
  );
}

function ItemCard({ i, dragging, review, onDragStart, onDragEnd }: { i: BomItem; dragging: boolean; review: boolean; onDragStart: () => void; onDragEnd: () => void }) {
  return (
    <div draggable onDragStart={onDragStart} onDragEnd={onDragEnd}
      className={cn('cursor-grab rounded-lg border border-line bg-white p-2.5 text-xs shadow-sm active:cursor-grabbing', dragging && 'opacity-40')}>
      <div className="flex items-start justify-between gap-1">
        <b dir="ltr">{i.item}</b>
        {review && <AlertTriangle size={13} className="shrink-0 text-amber-600" aria-label="לבדיקה" />}
      </div>
      <p className="mt-0.5 line-clamp-2 text-ink/60" dir="ltr">{i.description}</p>
      <p className="mt-1 text-ink/40">כמות: {num(i.total_qty)}</p>
    </div>
  );
}
