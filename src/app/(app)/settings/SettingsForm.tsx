'use client';

import { useState } from 'react';
import { CheckCircle2, CircleAlert, Send } from 'lucide-react';
import TierEditor from '@/components/TierEditor';
import { useAction } from '@/components/useAction';
import { toast } from '@/lib/toast';
import { saveSettings, sendTestEmail } from './actions';

type S = { display_name: string; company: string; email_subject_he: string; email_body_he: string; email_subject_en: string; email_body_en: string; email_signature: string; default_tiers: number[] };
type Mail = { ready: boolean; problem: string | null; sandbox: boolean; from: string; replyTo: string | null; testTo: string | null };

export default function SettingsForm({ init, email, mail, geminiOk }: { init: S; email: string; mail: Mail; geminiOk: boolean }) {
  const [s, setS] = useState(init);
  const { run, pending } = useAction();
  const set = (k: keyof S) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setS({ ...s, [k]: e.target.value });
  const Status = ({ ok, label, hint }: { ok: boolean; label: string; hint: string }) => (
    <div className="flex items-start gap-2 text-sm">
      {ok ? <CheckCircle2 size={16} className="mt-0.5 text-green-600" /> : <CircleAlert size={16} className="mt-0.5 text-amber-600" />}
      <div><b>{label}</b><p className="text-xs text-ink/60">{hint}</p></div>
    </div>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">פרופיל</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="dn">שם לתצוגה</label><input id="dn" className="input" value={s.display_name} onChange={set('display_name')} /></div>
            <div><label className="label" htmlFor="co">חברה</label><input id="co" className="input" value={s.company} onChange={set('company')} /></div>
          </div>
          <p className="text-xs text-ink/50">מחוברת כ- <span dir="ltr">{email}</span></p>
        </section>

        <section className="card space-y-3 p-5">
          <div>
            <h2 className="font-semibold">מדרגות כמות ברירת מחדל</h2>
            <p className="mt-1 text-xs text-ink/60">מדרגות שיוצעו בכל פרויקט חדש. בכל פרויקט אפשר לשנות אותן בנפרד.</p>
          </div>
          <TierEditor value={s.default_tiers} onChange={(t) => setS({ ...s, default_tiers: t })} />
        </section>

        <section className="card space-y-4 p-5">
          <div>
            <h2 className="font-semibold">תבניות מייל לבקשת מחיר</h2>
            <p className="mt-1 text-xs text-ink/60">משתנים זמינים: <code dir="ltr">{'{{supplier}} {{project}} {{category}} {{ref}} {{tiers}}'}</code>. {'{{ref}}'} מתווסף אוטומטית לנושא כדי לזהות את התשובה; הספק לא צריך להקליד אותו.</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="text-sm font-medium">עברית</h3>
              <input className="input" aria-label="נושא בעברית" value={s.email_subject_he} onChange={set('email_subject_he')} />
              <textarea className="input" rows={9} aria-label="גוף בעברית" value={s.email_body_he} onChange={set('email_body_he')} />
            </div>
            <div className="space-y-3" dir="ltr">
              <h3 className="text-sm font-medium">English</h3>
              <input className="input" aria-label="English subject" value={s.email_subject_en} onChange={set('email_subject_en')} />
              <textarea className="input" rows={9} aria-label="English body" value={s.email_body_en} onChange={set('email_body_en')} />
            </div>
          </div>
          <div><label className="label" htmlFor="sig">חתימה (מתווספת בסוף כל מייל)</label><textarea id="sig" className="input" rows={3} value={s.email_signature} onChange={set('email_signature')} /></div>
        </section>
        <button className="btn" disabled={pending}
          onClick={() => run(() => saveSettings({ ...s, display_name: s.display_name || null, company: s.company || null, email_signature: s.email_signature || null }), { ok: 'ההגדרות נשמרו' })}>שמירת הגדרות</button>
      </div>

      <aside className="card h-fit space-y-4 p-5">
        <h2 className="font-semibold">סטטוס חיבורים</h2>
        <Status ok={geminiOk} label="Gemini (AI)" hint={geminiOk ? 'מחובר' : 'חסר GEMINI_API_KEY במשתני הסביבה'} />
        <div className="text-sm">
          <b>Resend (בדיקה אופציונלית)</b>
          <p className="text-xs text-ink/60">{mail.ready ? (mail.sandbox ? `מיילי בדיקה יישלחו אל ${mail.testTo}` : 'מוגדר לשליחת מייל בדיקה') : 'לא מוגדר; בקשות מחיר עדיין נפתחות ב-Outlook כרגיל.'}</p>
        </div>
        {mail.ready && (
          <div className="space-y-2 rounded-lg bg-paper p-3 text-xs text-ink/70">
            <p dir="ltr">From: {mail.from}</p>
            {!mail.sandbox && <p dir="ltr">Reply-To: {mail.replyTo ?? '—'}</p>}
            <button className="btn-ghost btn-sm" disabled={pending}
              onClick={() => run(() => sendTestEmail(), { refresh: false, onDone: (to) => toast(`מייל בדיקה נשלח אל ${to}`) })}><Send size={13} /> שליחת מייל בדיקה</button>
          </div>
        )}
      </aside>
    </div>
  );
}
