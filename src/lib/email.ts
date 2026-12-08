import { UserError } from './action';

/* ---------- Resend: בדיקת מייל אופציונלית מדף ההגדרות ----------
 * בקשות מחיר לספקים נפתחות ב-Outlook ואינן משתמשות בשירות הזה.
 */
const strip = (v?: string) => (v ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const addrOf = (s: string) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim();
export const SANDBOX_FROM = 'AMS RFQ <onboarding@resend.dev>';

export function emailConfig() {
  const key = strip(process.env.RESEND_API_KEY);
  const from = strip(process.env.RESEND_FROM) || SANDBOX_FROM;
  const reply = strip(process.env.RESEND_REPLY_TO);
  const testTo = strip(process.env.RESEND_TEST_TO).toLowerCase();
  const sandbox = addrOf(from).toLowerCase().endsWith('@resend.dev');
  return {
    key, from, sandbox,
    replyTo: reply && EMAIL_RE.test(addrOf(reply)) && !/[\r\n]/.test(reply) ? reply : undefined,
    replyConfigured: !reply || (EMAIL_RE.test(addrOf(reply)) && !/[\r\n]/.test(reply)),
    testTo: EMAIL_RE.test(testTo) ? testTo : '',
    fromValid: EMAIL_RE.test(addrOf(from)) && !/[\r\n]/.test(from),
  };
}

/** האם אפשר לשלוח כרגע מהמערכת (מפתח קיים, ובמצב sandbox גם כתובת בדיקה) */
export function emailStatus() {
  const c = emailConfig();
  let problem: string | null = null;
  if (!c.key) problem = 'חסר RESEND_API_KEY';
  else if (!c.fromValid) problem = 'הערך של RESEND_FROM אינו תקין. הפורמט: AMS RFQ <onboarding@resend.dev>';
  else if (c.sandbox && !c.testTo) problem = 'חסר RESEND_TEST_TO: הכתובת איתה נרשמתם ל-Resend (במצב בדיקה Resend שולח רק אליה)';
  else if (!c.replyConfigured) problem = 'הערך של RESEND_REPLY_TO אינו כתובת מייל תקינה';
  else if (!c.sandbox && !c.replyTo) problem = 'חסר RESEND_REPLY_TO: הגדירו תיבת מייל פעילה לקבלת תשובות מהספקים';
  return { ready: !problem, problem, sandbox: c.sandbox, from: c.from, replyTo: c.replyTo ?? null, testTo: c.testTo || null };
}
export const resendConfigured = () => emailStatus().ready;

/** מונע Header Injection בנושא המייל */
export const cleanHeader = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, ' ').trim().slice(0, 250);

export function fillTemplate(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
}

export function cleanRfqBody(body: string) {
  return body
    .replace(/\r\n?/g, '\n')
    .replace(/^[ \t]*(?:אנא השיבו למייל זה ושמרו על קוד הבקשה בנושא|Please reply to this email and keep the reference code in the subject)\s*:?[^\r\n]*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newRefCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return 'RFQ-' + [...bytes].map((b) => REF_ALPHABET[b % REF_ALPHABET.length]).join('');
}
export const REF_REGEX = /RFQ-[A-HJ-NP-Z2-9]{6}/g;

function resendMessage(status: number, msg: string | undefined) {
  const m = (msg ?? '').slice(0, 200);
  if (status === 401) return 'RESEND_API_KEY לא תקין או נמחק. צרו מפתח חדש ב-Resend ועדכנו ב-Vercel';
  if (status === 403 && /own email|testing emails/i.test(m)) return 'במצב בדיקה Resend שולח רק לכתובת של בעל החשבון. ודאו ש-RESEND_TEST_TO זהה לכתובת שנרשמתם איתה ל-Resend';
  if (status === 403 && /domain/i.test(m)) return 'הדומיין ב-RESEND_FROM לא מאומת ב-Resend. לבדיקות השתמשו ב-AMS RFQ <onboarding@resend.dev>';
  if (status === 403) return `Resend דחה את השליחה: ${m || 'אין הרשאה'}`;
  if (status === 422) return `Resend דחה את הבקשה: ${m || 'פרטי מייל לא תקינים'}`;
  if (status === 429) return 'חריגה ממגבלת הקצב של Resend. נסו שוב בעוד רגע';
  return `שליחת המייל נכשלה (${status})${m ? `: ${m}` : ''}`;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendWithResend(o: {
  to: string[]; subject: string; text: string; attachment?: { filename: string; content: Buffer };
}) {
  const st = emailStatus();
  if (!st.ready) throw new UserError(st.problem ?? 'שליחה דרך Resend לא מוגדרת');
  const c = emailConfig();

  let to = o.to;
  let text = o.text;
  if (c.sandbox) {
    to = [c.testTo];
    text = `[מצב בדיקה (POC): המייל נועד במקור אל ${o.to.join(', ')} והופנה אליך]\n\n${o.text}`;
  }
  const payload = JSON.stringify({
    from: c.from, to, reply_to: c.replyTo, subject: cleanHeader(o.subject), text,
    attachments: o.attachment ? [{ filename: o.attachment.filename, content: o.attachment.content.toString('base64') }] : undefined,
  });

  // Resend מוגבל ל-2 בקשות בשנייה: ניסיון חוזר על 429 / שגיאת שרת
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
        body: payload,
        signal: AbortSignal.timeout(25_000),
      });
    } catch (e) {
      console.error('resend fetch', (e as Error)?.name, (e as Error)?.message);
      if (attempt < 2) { await sleep(800); continue; }
      throw new UserError('אין תקשורת עם Resend. נסו שוב בעוד רגע');
    }
    if (res.ok) return;
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await sleep((Number(res.headers.get('retry-after')) || 0) * 1000 || 700 * (attempt + 1));
      continue;
    }
    const j = (await res.json().catch(() => null)) as { name?: string; message?: string } | null;
    console.error('resend http', res.status, j?.name, j?.message); // הסיבה האמיתית נשמרת ב-Vercel Logs
    throw new UserError(resendMessage(res.status, j?.message));
  }
}
