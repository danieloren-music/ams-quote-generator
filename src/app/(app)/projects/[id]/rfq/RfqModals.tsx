'use client';

import { useEffect, useState } from 'react';
import { CheckCheck, Download, Mail, Send } from 'lucide-react';
import Modal from '@/components/Modal';
import { Badge } from '@/components/ui';
import { useAction } from '@/components/useAction';
import { cn } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Category, Supplier } from '@/lib/types';
import { createRfqs, markRfqSent, type RfqResult } from '../rfq-actions';

export type Tpl = { subject: string; body: string };
export type MailInfo = { ready: boolean; problem: string | null; sandbox: boolean; testTo: string | null };
export type Assignment = { supplier_id: string; item_ids: string[] };

export const mailto = (to: string[], subject: string, body: string) =>
  `mailto:${to.join(';')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

export function ComposeModal({ projectId, tiers, category, suppliers, assignments, mail, templates, onClose, onResults }: {
  projectId: string; tiers: number[]; category: Category | null; suppliers: Supplier[]; assignments: Assignment[];
  mail: MailInfo; templates: { he: Tpl; en: Tpl }; onClose: () => void; onResults: (r: RfqResult[]) => void;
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

  return (
    <Modal open onClose={onClose} title={category ? `בקשת הצעת מחיר – ${category.name}` : 'בקשת הצעת מחיר – לפי ספק'} size="lg"
      footer={<><button className="btn-ghost" onClick={onClose}>ביטול</button>
        <button className="btn" disabled={pending || noRecipients || !subject.trim() || !body.trim()}
          onClick={() => run(() => createRfqs(projectId, {
            category_id: category?.id ?? null, assignments,
            emails: Object.fromEntries(suppliers.map((s) => [s.id, [...emails[s.id]]])), subject, body,
          }), { refresh: true, onDone: (r) => r && onResults(r) })}>
          <Send size={15} /> {pending ? 'מעבד…' : mail.ready ? 'שליחה' : 'יצירת מיילים'}
        </button></>}>
      <div className="space-y-4">
        {!mail.ready && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">שליחה אוטומטית אינה מוגדרת ({mail.problem}). כרגע ייווצרו טיוטות וקבצים להורדה. ההגדרות נמצאות בדף ״הגדרות״ ובמשתני הסביבה ב-Vercel.</p>}
        {mail.ready && mail.sandbox && <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">מצב בדיקה (POC): המיילים יישלחו אל <b dir="ltr">{mail.testTo}</b> ולא אל הספקים עצמם. הקוד, הקובץ המצורף והתוכן זהים למה שהספק יקבל.</p>}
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
          המשתנים <code dir="ltr">{'{{supplier}} {{ref}} {{project}} {{category}} {{tiers}}'}</code> יוחלפו אוטומטית לכל ספק. יצורף קובץ Excel עם הפריטים של כל ספק וכמויות לפי המדרגות ({tiers.join(', ')} מערכות), וחתימה מההגדרות.
        </p>
      </div>
    </Modal>
  );
}

export function ResultsModal({ results, projectId, mail, onClose }: { results: RfqResult[]; projectId: string; mail: MailInfo; onClose: () => void }) {
  const { run, pending } = useAction();
  const [marked, setMarked] = useState<Set<string>>(new Set());
  useEffect(() => { if (results.every((r) => r.sent)) toast(mail.sandbox ? 'כל הבקשות נשלחו לכתובת הבדיקה' : 'כל הבקשות נשלחו'); }, [results, mail.sandbox]);
  return (
    <Modal open onClose={onClose} title={mail.ready ? 'תוצאות השליחה' : 'המיילים מוכנים'} size="lg" footer={<button className="btn" onClick={onClose}>סגירה</button>}>
      <ul className="space-y-3">
        {results.map((r, i) => (
          <li key={i} className="rounded-lg border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <b>{r.supplier}</b>
              {r.sent ? <Badge tone="green">{r.redirected ? 'נשלח לכתובת הבדיקה' : 'נשלח'}</Badge> : r.error ? <Badge tone="red">{r.error}</Badge> : <Badge tone="amber">טיוטה</Badge>}
            </div>
            {r.rfq_id && !r.sent && (
              <div className="mt-2 flex flex-wrap gap-2">
                <a className="btn btn-sm" href={mailto(r.to, r.subject, r.body)}><Mail size={14} /> פתיחה בתוכנת המייל</a>
                <a className="btn-ghost btn-sm" href={`/api/rfqs/${r.rfq_id}/attachment`}><Download size={14} /> הורדת קובץ Excel</a>
                <button className="btn-ghost btn-sm" disabled={pending || marked.has(r.rfq_id)} onClick={() => run(() => markRfqSent(projectId, r.rfq_id), { ok: 'סומן כנשלח', onDone: () => setMarked(new Set(marked).add(r.rfq_id)) })}>
                  <CheckCheck size={14} /> {marked.has(r.rfq_id) ? 'סומן כנשלח' : 'סימון כנשלח'}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {results.some((r) => r.rfq_id && !r.sent) && <p className="mt-3 text-xs text-ink/60">צרפו ידנית את קובץ ה-Excel למייל שנפתח. קוד הבקשה כבר מופיע בנושא, וכך המערכת תזהה את התשובה.</p>}
    </Modal>
  );
}
