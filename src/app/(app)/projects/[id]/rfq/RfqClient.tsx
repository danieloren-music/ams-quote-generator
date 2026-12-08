'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Bell, Download, Send, Trash2, Truck } from 'lucide-react';
import ConfirmDelete from '@/components/ConfirmDelete';
import Modal from '@/components/Modal';
import { Badge, Empty } from '@/components/ui';
import { useAction } from '@/components/useAction';
import { cn, dateHe, num } from '@/lib/format';
import { toast } from '@/lib/toast';
import { openOutlookDraft, type OutlookDraft } from '@/lib/outlook';
import { RFQ_STATUS_LABELS, type BomItem, type Category, type Rfq, type Supplier } from '@/lib/types';
import { deleteRfq, markRfqSent, prepareDraftRfq, prepareRfqReminder, type RfqResult } from '../rfq-actions';
import { ComposeModal, ResultsModal, type Tpl } from './RfqModals';
import VendorMode from './VendorMode';
import { SupplierModal } from '@/app/(app)/suppliers/SuppliersManager';

export type RfqRow = Pick<Rfq, 'id' | 'ref_code' | 'subject' | 'status' | 'sent_via' | 'sent_at' | 'replied_at' | 'created_at' | 'category_id' | 'to_emails'> & { supplier_name: string; item_count: number };
const tone = { draft: 'gray', sent: 'amber', replied: 'green', closed: 'gray' } as const;

export default function RfqClient({ projectId, projectName, tiers, items, categories, suppliers, rfqs, priced, templates }: {
  projectId: string; projectName: string; tiers: number[]; items: BomItem[]; categories: Category[]; suppliers: Supplier[]; rfqs: RfqRow[]; priced: string[];
  templates: { he: Tpl; en: Tpl };
}) {
  const { run, pending } = useAction();
  const pricedSet = useMemo(() => new Set(priced), [priced]);
  const rfqItems = useMemo(() => items.filter((i) => i.sourcing === 'rfq'), [items]);
  const byCat = (id: string) => rfqItems.filter((i) => i.category_id === id);
  const cats = categories.filter((c) => byCat(c.id).length > 0);
  const uncategorized = rfqItems.filter((i) => !i.category_id).length;

  const [catId, setCatId] = useState<string | null>(cats[0]?.id ?? null);
  const [selItems, setSelItems] = useState<Set<string>>(new Set());
  const [selSup, setSelSup] = useState<Set<string>>(new Set());
  const [compose, setCompose] = useState(false);
  const [results, setResults] = useState<RfqResult[] | null>(null);
  const [delRfq, setDelRfq] = useState<RfqRow | null>(null);
  const [remindRfq, setRemindRfq] = useState<RfqRow | null>(null);
  const [openedDraft, setOpenedDraft] = useState<OutlookDraft | null>(null);
  const [newSupplierOpen, setNewSupplierOpen] = useState(false);
  const [mode, setMode] = useState<'category' | 'vendor'>('category');
  const hasVendors = useMemo(() => rfqItems.some((i) => i.vendor_name), [rfqItems]);

  const catItems = catId ? byCat(catId) : [];
  const catSups = suppliers.filter((s) => catId && s.category_ids.includes(catId));
  useEffect(() => { setSelItems(new Set(catItems.filter((i) => !pricedSet.has(i.id)).map((i) => i.id))); setSelSup(new Set()); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [catId, items.length]);

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, v: string) => { const n = new Set(set); n.has(v) ? n.delete(v) : n.add(v); setter(n); };
  const category = categories.find((c) => c.id === catId);

  if (!rfqItems.length && !rfqs.length)
    return <Empty title="אין פריטים לשליחה לספקים" hint="העלו BOM וסווגו אותו לקטגוריות"><Link href={`/projects/${projectId}/categories`} className="btn">לחלוקת קטגוריות</Link></Empty>;

  return (
    <div className="space-y-8">
      <div className="flex w-fit overflow-hidden rounded-lg border border-line text-sm">
        <button className={cn('px-4 py-2', mode === 'category' ? 'bg-brand text-white' : 'bg-white hover:bg-paper')} onClick={() => setMode('category')}>לפי קטגוריה</button>
        <button className={cn('px-4 py-2', mode === 'vendor' ? 'bg-brand text-white' : 'bg-white hover:bg-paper')} onClick={() => setMode('vendor')}>לפי ספק מהקובץ{hasVendors ? '' : ' (אין בקובץ)'}</button>
      </div>
      {uncategorized > 0 && <p className="text-sm text-amber-700">{uncategorized} פריטים עדיין ללא קטגוריה ולכן לא מופיעים כאן. <Link className="underline" href={`/projects/${projectId}/categories`}>לסיווג</Link></p>}

      {mode === 'vendor' ? (
        <VendorMode projectId={projectId} projectName={projectName} tiers={tiers} items={rfqItems} categories={categories} suppliers={suppliers} priced={pricedSet} templates={templates} onResults={setResults} />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <aside className="card h-fit p-2">
          <h2 className="px-2 py-1 text-sm font-semibold">קטגוריות</h2>
          <ul className="space-y-0.5">
            {cats.map((c) => {
              const its = byCat(c.id);
              const done = its.filter((i) => pricedSet.has(i.id)).length;
              const sent = rfqs.filter((r) => r.category_id === c.id).length;
              return (
                <li key={c.id}>
                  <button onClick={() => setCatId(c.id)} className={cn('w-full rounded-lg px-3 py-2 text-start text-sm', catId === c.id ? 'bg-brand-soft' : 'hover:bg-paper')}>
                    <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /><span className="truncate font-medium">{c.name}</span></span>
                    <span className="mt-0.5 block ps-4 text-xs text-ink/50">{its.length} פריטים · {done} עם מחיר{sent ? ` · ${sent} בקשות` : ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {category ? (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{category.name}</h2>
              <button className="btn" disabled={!selItems.size || !selSup.size} onClick={() => setCompose(true)}>
                <Send size={16} /> הכנה ב-Outlook ({selSup.size} ספקים · {selItems.size} פריטים)
              </button>
            </div>

            <div className="grid gap-5 xl:grid-cols-2">
              <div className="card">
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <h3 className="text-sm font-semibold">פריטים לבקשה</h3>
                  <button className="text-xs text-brand hover:underline" onClick={() => setSelItems(selItems.size === catItems.length ? new Set() : new Set(catItems.map((i) => i.id)))}>{selItems.size === catItems.length ? 'נקה הכל' : 'בחר הכל'}</button>
                </div>
                <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                  {catItems.map((i) => (
                    <li key={i.id}>
                      <label className="flex cursor-pointer items-start gap-2.5 px-4 py-2 text-sm hover:bg-paper">
                        <input type="checkbox" className="mt-1" checked={selItems.has(i.id)} onChange={() => toggle(selItems, setSelItems, i.id)} />
                        <span className="min-w-0 flex-1"><b dir="ltr" className="block">{i.item}</b><span className="block truncate text-xs text-ink/60" dir="ltr">{i.description}</span></span>
                        <span className="text-xs text-ink/50">x{num(i.total_qty)}</span>
                        {pricedSet.has(i.id) && <Badge tone="green">יש מחיר</Badge>}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="card">
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <h3 className="text-sm font-semibold">ספקים בקטגוריה</h3>
                  <button type="button" className="text-xs text-brand hover:underline" onClick={() => setNewSupplierOpen(true)}>+ ספק חדש</button>
                </div>
                {!catSups.length ? (
                  <p className="p-6 text-center text-sm text-ink/60">אין ספקים בקטגוריה. <button className="text-brand underline" onClick={() => setNewSupplierOpen(true)}>הוסיפו ספק</button></p>
                ) : (
                  <ul className="divide-y divide-line">
                    {catSups.map((s) => (
                      <li key={s.id}>
                        <label className={cn('flex items-start gap-2.5 px-4 py-3 text-sm', s.contacts.length ? 'cursor-pointer hover:bg-paper' : 'opacity-60')}>
                          <input type="checkbox" className="mt-1" disabled={!s.contacts.length} checked={selSup.has(s.id)} onChange={() => toggle(selSup, setSelSup, s.id)} />
                          <span className="min-w-0 flex-1"><b className="flex items-center gap-1.5"><Truck size={13} className="text-ink/40" />{s.name}</b>
                            <span className="block truncate text-xs text-ink/60" dir="ltr">{s.contacts.length ? s.contacts.map((c) => c.email).join(', ') : 'אין כתובת מייל'}</span></span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        ) : <Empty title="בחרו קטגוריה" />}
      </div>
      )}

      <section>
        <h2 className="mb-3 font-semibold">היסטוריית בקשות <span className="text-sm font-normal text-ink/50">({rfqs.length})</span></h2>
        {!rfqs.length ? <Empty title="עדיין לא נשלחו בקשות" /> : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="border-b border-line bg-paper/60"><tr>{['קוד', 'ספק', 'קטגוריה', 'פריטים', 'סטטוס', 'תאריך', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {rfqs.map((r) => {
                  const c = categories.find((x) => x.id === r.category_id);
                  return (
                    <tr key={r.id}>
                      <td className="td font-mono text-xs" dir="ltr">{r.ref_code}</td>
                      <td className="td font-medium">{r.supplier_name}</td>
                      <td className="td">{c ? <Badge color={c.color}>{c.name}</Badge> : '—'}</td>
                      <td className="td">{r.item_count}</td>
                      <td className="td"><Badge tone={tone[r.status]}>{RFQ_STATUS_LABELS[r.status]}</Badge></td>
                      <td className="td text-xs text-ink/60">{dateHe(r.sent_at ?? r.created_at)}</td>
                      <td className="td whitespace-nowrap">
                        <a className="icon-btn" href={`/api/rfqs/${r.id}/attachment`} title="הורדת הקובץ שנשלח" aria-label="הורדת קובץ"><Download size={15} /></a>
                        {r.status === 'draft' && (
                          <button className="icon-btn" title="פתיחת טיוטה ב-Outlook" aria-label="פתיחת טיוטה ב-Outlook" disabled={pending}
                            onClick={() => run(() => prepareDraftRfq(projectId, r.id), {
                              refresh: false, onDone: (draft) => {
                                if (!draft) return;
                                openOutlookDraft(draft);
                                setOpenedDraft(draft);
                                toast('Outlook נפתח וקובץ Excel ירד. צרפו אותו ושלחו את ההודעה.');
                              },
                            })}><Send size={15} /></button>
                        )}
                        {r.status === 'sent' && (
                          <button className="icon-btn" title="פתיחת תזכורת ב-Outlook" aria-label="תזכורת" disabled={pending}
                            onClick={() => setRemindRfq(r)}><Bell size={15} /></button>
                        )}
                        <button className="icon-btn hover:text-red-600" aria-label="מחיקה" onClick={() => setDelRfq(r)}><Trash2 size={15} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {compose && category && (
        <ComposeModal projectId={projectId} projectName={projectName} tiers={tiers} category={category} templates={templates}
          suppliers={catSups.filter((s) => selSup.has(s.id))} assignments={catSups.filter((s) => selSup.has(s.id)).map((s) => ({ supplier_id: s.id, item_ids: [...selItems] }))}
          onClose={() => setCompose(false)} onResults={(r) => { setCompose(false); setResults(r); }} />
      )}
      {results && <ResultsModal results={results} projectId={projectId} onClose={() => setResults(null)} />}
      {remindRfq && (
        <Modal open onClose={() => setRemindRfq(null)} title={`שליחת תזכורת ${remindRfq.ref_code}`} size="sm"
          footer={<><button className="btn-ghost" onClick={() => setRemindRfq(null)}>ביטול</button>
            <button className="btn" disabled={pending} onClick={() => run(() => prepareRfqReminder(projectId, remindRfq.id), {
              refresh: false, onDone: (draft) => {
                if (!draft) return;
                openOutlookDraft(draft);
                setRemindRfq(null);
                toast('Outlook נפתח וקובץ Excel ירד. צרפו אותו ושלחו את התזכורת.');
              },
            })}>פתיחה ב-Outlook</button></>}>
          <p className="text-sm">התזכורת תיפתח ב-Outlook והקובץ ירד למחשב. יש לצרף אותו ולשלוח.</p>
          <p className="mt-2 break-all text-sm" dir="ltr">{remindRfq.to_emails.join(', ')}</p>
        </Modal>
      )}
      {openedDraft && (
        <Modal open onClose={() => setOpenedDraft(null)} title="עדכון סטטוס בקשת המחיר" size="sm"
          footer={<><button className="btn-ghost" onClick={() => setOpenedDraft(null)}>עדיין לא שלחתי</button>
            <button className="btn" disabled={pending} onClick={() => run(() => markRfqSent(projectId, openedDraft.rfq_id), {
              refresh: true, ok: 'הבקשה סומנה כנשלחה', onDone: () => setOpenedDraft(null),
            })}>שלחתי — סמן כנשלח</button></>}>
          <p className="text-sm">Outlook נפתח וקובץ ה-Excel ירד. אחרי שצירפתם אותו ולחצתם Send, סמנו כאן כדי לעדכן את היסטוריית הבקשות.</p>
        </Modal>
      )}
      {newSupplierOpen && category && (
        <SupplierModal
          init={null}
          categories={categories}
          defaultCategory={category.id}
          onClose={() => setNewSupplierOpen(false)}
          onSaved={(id) => setSelSup((current) => new Set(current).add(id))}
        />
      )}
      <ConfirmDelete open={!!delRfq} onClose={() => setDelRfq(null)} busy={pending} phrase={delRfq?.ref_code ?? ''} title="מחיקת בקשת מחיר"
        description="הבקשה תימחק מההיסטוריה. הצעות מחיר שכבר נקלטו ממנה יישארו."
        onConfirm={() => run(() => deleteRfq(projectId, delRfq!.id, delRfq!.ref_code), { ok: 'נמחק', onDone: () => setDelRfq(null) })} />
    </div>
  );
}
