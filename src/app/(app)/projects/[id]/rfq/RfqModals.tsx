'use client';

import { useState } from 'react';
import { Send } from 'lucide-react';
import Modal from '@/components/Modal';
import { Badge } from '@/components/ui';
import { useAction } from '@/components/useAction';
import { cn } from '@/lib/format';
import { openOutlookDraft } from '@/lib/outlook';
import type { Category, Supplier } from '@/lib/types';
import { createRfqs, markRfqSent, type RfqResult } from '../rfq-actions';

export type Tpl = { subject: string; body: string };
export type Assignment = { supplier_id: string; item_ids: string[] };

export function ComposeModal({ projectId, projectName, tiers, category, suppliers, assignments, templates, onClose, onResults }: {
  projectId: string; projectName: string; tiers: number[]; category: Category | null; suppliers: Supplier[]; assignments: Assignment[];
  templates: { he: Tpl; en: Tpl }; onClose: () => void; onResults: (r: RfqResult[]) => void;
}) {
  const [lang, setLang] = useState<'he' | 'en'>('he');
  const [subject, setSubject] = useState(templates.he.subject);
  const [body, setBody] = useState(templates.he.body);
  const [emails, setEmails] = useState<Record<string, Set<string>>>(() => Object.fromEntries(suppliers.map((s) => [s.id, new Set(s.contacts.map((c) => c.email))])));
  const { run, pending } = useAction();
  const switchLang = (l: 'he' | 'en') => { setLang(l); setSubject(templates[l].subject); setBody(templates[l].body); };
  const tgl = (sid: string, e: string) => setEmails((m) => { const n = new Set(m[sid]); n.has(e) ? n.delete(e) : n.add(e); return { ...m, [sid]: n }; });
  const noRecipients = suppliers.some((s) => emails[s.id].size === 0);
  const count = (sid: string) => assignments.find((a) => a.supplier_id === sid)?.item_ids.length ?? 0;
  const previewVars: Record<string, string> = {
    supplier: suppliers[0]?.name ?? 'ספק לדוגמה',
    project: projectName || 'הפרויקט',
    category: category?.name ?? 'כללי',
    ref: 'RFQ-ABC123',
    tiers: tiers.join(', '),
  };
  const preview = (value: string) => value.replace(/\{\{(\w+)\}\}/g, (_, key: string) => previewVars[key] ?? '');

  return (
    <Modal open onClose={onClose} title={category ? `בקשת הצעת מחיר – ${category.name}` : 'בקשת הצעת מחיר – לפי ספק'} size="lg"
      footer={<><button className="btn-ghost" onClick={onClose}>ביטול</button>
      <button className="btn" disabled={pending || noRecipients || !subject.trim() || !body.trim()}
          onClick={() => run(() => createRfqs(projectId, {
            category_id: category?.id ?? null, assignments,
            emails: Object.fromEntries(suppliers.map((s) => [s.id, [...emails[s.id]]])), subject, body,
          }), { refresh: true, onDone: (r) => {
            if (!r) return;
            const first = r.find((item) => item.rfq_id && !item.error);
            if (first) openOutlookDraft(first);
            onResults(r);
          } })}>
        <Send size={15} /> {pending ? 'מכין…' : 'הכנה ופתיחה ב-Outlook'}
        </button></>}>
      <div className="space-y-4">
      <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
        הבקשות יישמרו כטיוטות וייפתחו ב-Outlook עם הנמען, הנושא והתוכן. קובץ Excel לכל ספק יורד למחשב; יש לצרף אותו באאוטלוק ולשלוח. אחרי השליחה סמנו זאת בחלון התוצאות כדי לעדכן את ההיסטוריה.
      </p>
        <div>
          <span className="label">נמענים</span>
          <ul className="space-y-2">
            {suppliers.map((s) => (
              <li key={s.id} className="rounded-lg border border-line p-2.5">
                <b className="text-sm">{s.name}</b> <span className="text-xs text-ink/50">· {count(s.id)} פריטים</span>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {s.contacts.map((c) => (
                    <label key={c.id} className="flex items-center gap-1.5 text-xs" dir="ltr"><input type="checkbox" checked={emails[s.id].has(c.email)} onChange={() => tgl(s.id, c.email)} />{c.email}</label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {noRecipients && <p className="mt-1 text-xs text-red-600">יש לבחור לפחות כתובת אחת לכל ספק</p>}
        </div>
        <div className="flex items-center justify-between">
          <span className="label mb-0">תוכן ההודעה</span>
          <div className="flex overflow-hidden rounded-lg border border-line text-xs">
            {(['he', 'en'] as const).map((l) => <button key={l} className={cn('px-3 py-1', lang === l ? 'bg-brand text-white' : 'bg-white')} onClick={() => switchLang(l)}>{l === 'he' ? 'עברית' : 'English'}</button>)}
          </div>
        </div>
        <input className="input" aria-label="נושא" value={subject} onChange={(e) => setSubject(e.target.value)} dir={lang === 'en' ? 'ltr' : 'rtl'} />
        <textarea className="input" rows={10} aria-label="גוף ההודעה" value={body} onChange={(e) => setBody(e.target.value)} dir={lang === 'en' ? 'ltr' : 'rtl'} />
        <p className="text-xs text-ink/50">
          המשתנים <code dir="ltr">{'{{supplier}} {{ref}} {{project}} {{category}} {{tiers}}'}</code> יוחלפו אוטומטית לכל ספק. קובץ Excel עם הפריטים והכמויות יורד בנפרד, ויש לצרף אותו ב-Outlook. החתימה מההגדרות תתווסף לתוכן.
        </p>
        <details className="rounded-lg border border-line p-3 text-sm">
          <summary className="cursor-pointer font-medium">תצוגת דוגמה לפני שליחה</summary>
          <p className="mt-2 text-xs text-ink/50">הדוגמה מיועדת ל-{previewVars.supplier}; הקוד שיופיע במייל בפועל יהיה ייחודי לכל בקשה.</p>
          <p className="mt-2 font-medium">{preview(subject)}</p>
          <p className="mt-2 whitespace-pre-wrap text-ink/70">{preview(body)}</p>
        </details>
      </div>
    </Modal>
  );
}

export function ResultsModal({ results, projectId, onClose }: { results: RfqResult[]; projectId: string; onClose: () => void }) {
  const { run, pending } = useAction();
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [openedIds, setOpenedIds] = useState<Set<string>>(() => {
    const first = results.find((r) => r.rfq_id && !r.error);
    return first ? new Set([first.rfq_id]) : new Set<string>();
  });
  return (
    <Modal open onClose={onClose} title="טיוטות Outlook" size="lg" footer={<button className="btn" onClick={onClose}>סגירה</button>}>
      <ul className="space-y-3">
        {results.map((r, i) => (
          <li key={i} className="rounded-lg border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <b>{r.supplier}</b>
              {r.error ? <Badge tone="red">{r.error}</Badge> : sentIds.has(r.rfq_id) ? <Badge tone="green">סומן כנשלח</Badge> : openedIds.has(r.rfq_id) ? <Badge tone="blue">נפתח ב-Outlook</Badge> : <Badge tone="amber">טיוטה מוכנה</Badge>}
            </div>
            {r.rfq_id && !sentIds.has(r.rfq_id) && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn btn-sm" onClick={() => {
                  openOutlookDraft(r);
                  setOpenedIds((current) => new Set(current).add(r.rfq_id));
                }}><Send size={14} /> פתיחת Outlook והורדת Excel</button>
                {openedIds.has(r.rfq_id) && <button className="btn-ghost btn-sm" disabled={pending} onClick={() => run(() => markRfqSent(projectId, r.rfq_id), {
                  refresh: true, ok: 'הבקשה סומנה כנשלחה', onDone: () => setSentIds((current) => new Set(current).add(r.rfq_id)),
                })}>שלחתי — עדכון סטטוס</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-ink/60">המערכת אינה יכולה לדעת אם Outlook שלח את ההודעה. סמנו ״שלחתי״ רק אחרי שלחצתם Send; אפשר לצרף את קובץ ה-Excel שהורד.</p>
    </Modal>
  );
}
