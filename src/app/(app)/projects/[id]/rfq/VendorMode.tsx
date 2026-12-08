'use client';

import { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Plus, Search, Send, Sparkles, X } from 'lucide-react';
import Modal from '@/components/Modal';
import { Badge, Empty } from '@/components/ui';
import { useAction } from '@/components/useAction';
import type { SupplierLookup } from '@/lib/gemini';
import { cn } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { BomItem, Category, Supplier } from '@/lib/types';
import { groupByVendor, vendorKey } from '@/lib/vendors';
import type { RfqResult } from '../rfq-actions';
import { saveVendorContacts } from '../vendor-actions';
import { ComposeModal, type MailInfo, type Tpl } from './RfqModals';

interface Row {
  vendor: string; include: boolean; supplierName: string; phone: string; website: string | null;
  emails: { email: string; label: string | null; off_domain: boolean; on: boolean }[];
  manual: string; confidence: SupplierLookup['confidence'] | null; note: string | null; sources: SupplierLookup['sources']; error?: string;
  existing: string | null;
}
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CONF: Record<string, { t: string; tone: 'green' | 'amber' | 'red' }> = {
  high: { t: 'ביטחון גבוה', tone: 'green' }, medium: { t: 'ביטחון בינוני', tone: 'amber' }, low: { t: 'ביטחון נמוך', tone: 'red' },
};

/** שליחה לפי שמות הספקים שמופיעים בקובץ ה-BOM, כולל השלמת פרטי קשר אוטומטית (Gemini + חיפוש Google) */
export default function VendorMode({ projectId, projectName, tiers, items, suppliers, priced, mail, templates, onResults }: {
  projectId: string; projectName: string; tiers: number[]; items: BomItem[]; categories: Category[]; suppliers: Supplier[]; priced: Set<string>;
  mail: MailInfo; templates: { he: Tpl; en: Tpl }; onResults: (r: RfqResult[]) => void;
}) {
  const groups = useMemo(() => groupByVendor(items), [items]);
  const supByKey = useMemo(() => new Map(suppliers.map((s) => [vendorKey(s.name), s])), [suppliers]);
  const rows = useMemo(() => groups.map((g) => {
    const supplier = supByKey.get(g.key) ?? null;
    const toSend = g.itemIds.filter((id) => !priced.has(id));
    return { ...g, supplier, toSend, ready: !!supplier?.contacts.length && toSend.length > 0 };
  }), [groups, supByKey, priced]);

  const [sel, setSel] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [review, setReview] = useState<Row[] | null>(null);
  const [compose, setCompose] = useState(false);

  const missing = rows.filter((r) => !r.supplier?.contacts.length);
  const chosen = rows.filter((r) => sel.has(r.key) && r.ready);
  const toggle = (k: string) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  const blank = (vendor: string): Row => {
    const ex = supByKey.get(vendorKey(vendor)) ?? null;
    return { vendor, include: true, supplierName: ex?.name ?? vendor, phone: ex?.phone ?? '', website: null, emails: [], manual: '', confidence: null, note: null, sources: [], existing: ex?.name ?? null };
  };
  const fromLookup = (r: SupplierLookup): Row => ({
    ...blank(r.query), supplierName: supByKey.get(vendorKey(r.query))?.name ?? r.query, phone: r.phone ?? supByKey.get(vendorKey(r.query))?.phone ?? '', website: r.website,
    emails: r.emails.map((e) => ({ ...e, on: !e.off_domain })), confidence: r.confidence, note: r.note, sources: r.sources, error: r.error,
  });

  async function lookup(names: string[]) {
    if (!names.length) return;
    setProgress({ done: 0, total: names.length });
    const out: Row[] = [];
    try {
      for (let i = 0; i < names.length; i += 5) {
        const res = await fetch(`/api/projects/${projectId}/suppliers/lookup`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vendors: names.slice(i, i + 5) }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || 'החיפוש נכשל');
        out.push(...(j.results as SupplierLookup[]).map(fromLookup));
        setProgress({ done: Math.min(i + 5, names.length), total: names.length });
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setProgress(null);
      if (out.length) setReview(out);
    }
  }

  if (!groups.length) {
    return <Empty title="לא זוהו שמות ספקים בקובץ ה-BOM" hint="אם בקובץ יש עמודת ספק (Vendor / Supplier / ספק), העלו אותו שוב בלשונית ״מפרט טכני״ והעמודה תזוהה אוטומטית. אפשר גם להוסיף ספק לפריט ידנית בעריכת פריט." />;
  }

  return (
    <section className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-60 flex-1">
          <h2 className="font-semibold">ספקים מהקובץ ({rows.length})</h2>
          <p className="text-sm text-ink/60">למי שחסרים פרטי קשר, המערכת מחפשת ב-Google (באמצעות Gemini) מייל וטלפון. אתם בודקים ומאשרים לפני השמירה, ורק אז אפשר לשלוח.</p>
        </div>
        <button className="btn" disabled={!!progress || !missing.length} onClick={() => lookup(missing.slice(0, 40).map((r) => r.name))}>
          <Sparkles size={16} /> {progress ? `מחפש… ${progress.done}/${progress.total}` : `חיפוש פרטי קשר למי שחסר (${missing.length})`}
        </button>
        <button className="btn" disabled={!mail.ready || !chosen.length} onClick={() => setCompose(true)}>
          <Send size={16} /> {mail.ready ? (mail.sandbox ? 'שליחת בדיקה' : 'שליחה מתוך המערכת') : 'שליחה לא מוגדרת'} ({chosen.length} ספקים · {chosen.reduce((n, r) => n + r.toSend.length, 0)} פריטים)
        </button>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[820px]">
          <thead className="border-b border-line bg-paper/60"><tr>
            <th className="th w-8"><input type="checkbox" aria-label="בחירת כל הספקים המוכנים" checked={rows.some((r) => r.ready) && rows.filter((r) => r.ready).every((r) => sel.has(r.key))}
              onChange={(e) => setSel(e.target.checked ? new Set(rows.filter((r) => r.ready).map((r) => r.key)) : new Set())} /></th>
            {['ספק בקובץ', 'פריטים', 'ספק במערכת', 'מייל', ''].map((h) => <th key={h} className="th">{h}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.key} className={cn(!r.ready && 'bg-paper/30')}>
                <td className="td"><input type="checkbox" aria-label={`בחירת ${r.name}`} disabled={!r.ready} checked={sel.has(r.key)} onChange={() => toggle(r.key)} /></td>
                <td className="td font-medium">{r.name}</td>
                <td className="td text-sm">{r.toSend.length}{r.itemIds.length > r.toSend.length && <span className="text-xs text-ink/50"> (+{r.itemIds.length - r.toSend.length} עם מחיר)</span>}</td>
                <td className="td text-sm">{r.supplier ? r.supplier.name : <Badge tone="amber">לא קיים</Badge>}</td>
                <td className="td text-xs" dir="ltr">{r.supplier?.contacts.length ? r.supplier.contacts.map((c) => c.email).join(', ') : <span className="text-amber-700" dir="rtl">חסר מייל</span>}</td>
                <td className="td whitespace-nowrap">
                  <button className="btn-ghost btn-sm" disabled={!!progress} onClick={() => lookup([r.name])}><Search size={13} /> {r.supplier?.contacts.length ? 'חיפוש מחדש' : 'חיפוש ב-Google'}</button>
                  <button className="icon-btn" aria-label="הזנה ידנית" title="הזנה ידנית" onClick={() => setReview([blank(r.name)])}><Pencil size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {review && <ReviewModal projectId={projectId} rows={review} setRows={setReview} onClose={() => setReview(null)} />}
      {compose && (
        <ComposeModal projectId={projectId} projectName={projectName} tiers={tiers} category={null} mail={mail} templates={templates}
          suppliers={chosen.map((r) => r.supplier!)} assignments={chosen.map((r) => ({ supplier_id: r.supplier!.id, item_ids: r.toSend }))}
          onClose={() => setCompose(false)} onResults={(res) => { setCompose(false); setSel(new Set()); onResults(res); }} />
      )}
    </section>
  );
}

function ReviewModal({ projectId, rows, setRows, onClose }: { projectId: string; rows: Row[]; setRows: (r: Row[]) => void; onClose: () => void }) {
  const { run, pending } = useAction();
  const upd = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const emailsOf = (r: Row) => r.emails.filter((e) => e.on).map((e) => e.email);
  const valid = (r: Row) => r.include && r.supplierName.trim() && emailsOf(r).length > 0;
  const n = rows.filter(valid).length;

  const addManual = (i: number) => {
    const e = rows[i].manual.trim().toLowerCase();
    if (!EMAIL_RE.test(e)) return toast('כתובת מייל לא תקינה', 'error');
    if (rows[i].emails.some((x) => x.email === e)) return upd(i, { manual: '' });
    upd(i, { manual: '', emails: [...rows[i].emails, { email: e, label: 'ידני', off_domain: false, on: true }] });
  };

  return (
    <Modal open onClose={onClose} title="בדיקת פרטי הקשר שנמצאו" size="xl"
      footer={<><button className="btn-ghost" onClick={onClose}>ביטול</button>
        <button className="btn" disabled={pending || !n} onClick={() => run(() => saveVendorContacts(projectId, rows.filter(valid).map((r) => ({
          vendor_name: r.vendor, supplier_name: r.supplierName.trim(), phone: r.phone.trim() || null, website: r.website,
          contacts: emailsOf(r).map((email) => ({ email, name: null })),
        }))), { ok: 'הספקים נשמרו. אפשר לבחור אותם ולשלוח', onDone: onClose })}>
          שמירת {n} ספקים</button></>}>
      <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        הפרטים נאספו אוטומטית מהאינטרנט ועלולים להיות שגויים. לפני שמירה, בדקו שהכתובת שייכת לספק הנכון (הקישורים למקורות מוצגים בכל כרטיס). כתובות שהדומיין שלהן שונה מאתר החברה מסומנות ולא נבחרות אוטומטית.
      </p>
      <ul className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.vendor} className={cn('rounded-lg border p-3', r.include ? 'border-line' : 'border-line opacity-60')}>
            <div className="flex flex-wrap items-center gap-2">
              <input type="checkbox" aria-label="הכללה" checked={r.include} onChange={(e) => upd(i, { include: e.target.checked })} />
              <b>{r.vendor}</b>
              {r.confidence && <Badge tone={CONF[r.confidence].tone}>{CONF[r.confidence].t}</Badge>}
              {r.existing && <Badge tone="blue">קיים במערכת: יתווספו אליו כתובות</Badge>}
              {r.error && <Badge tone="red">{r.error}</Badge>}
            </div>
            {r.note && <p className="mt-1 text-xs text-ink/60">{r.note}</p>}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div><label className="label text-xs">שם הספק במערכת</label><input className="input py-1" value={r.supplierName} onChange={(e) => upd(i, { supplierName: e.target.value })} /></div>
              <div><label className="label text-xs">טלפון (אופציונלי)</label><input className="input py-1" dir="ltr" value={r.phone} onChange={(e) => upd(i, { phone: e.target.value })} /></div>
            </div>
            <div className="mt-3">
              <span className="label text-xs">כתובות מייל</span>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {r.emails.map((e, k) => (
                  <label key={e.email} className="flex items-center gap-1.5 text-sm" dir="ltr">
                    <input type="checkbox" checked={e.on} onChange={(ev) => upd(i, { emails: r.emails.map((x, j) => (j === k ? { ...x, on: ev.target.checked } : x)) })} />
                    {e.email}{e.label && <span className="text-xs text-ink/50">({e.label})</span>}
                    {e.off_domain && <span className="rounded bg-amber-100 px-1 text-[11px] text-amber-800" dir="rtl">דומיין שונה מהאתר</span>}
                    <button type="button" aria-label="הסרה" className="text-ink/40 hover:text-red-600" onClick={() => upd(i, { emails: r.emails.filter((_, j) => j !== k) })}><X size={13} /></button>
                  </label>
                ))}
                {!r.emails.length && <span className="text-sm text-amber-700">לא נמצאה כתובת מייל. אפשר להוסיף ידנית:</span>}
              </div>
              <div className="mt-2 flex max-w-sm gap-2">
                <input className="input py-1" dir="ltr" placeholder="name@supplier.com" aria-label="הוספת מייל ידנית" value={r.manual} onChange={(e) => upd(i, { manual: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addManual(i); } }} />
                <button type="button" className="btn-ghost btn-sm" onClick={() => addManual(i)}><Plus size={13} /> הוספה</button>
              </div>
            </div>
            {(r.website || r.sources.length > 0) && (
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/60">
                {r.website && <a className="inline-flex items-center gap-1 text-brand hover:underline" dir="ltr" href={r.website} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} />{r.website.replace(/^https?:\/\//, '')}</a>}
                {r.sources.length > 0 && <span>מקורות:</span>}
                {r.sources.map((s) => <a key={s.uri} className="text-brand hover:underline" dir="ltr" href={s.uri} target="_blank" rel="noopener noreferrer">{s.title || 'מקור'}</a>)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
