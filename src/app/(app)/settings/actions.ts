'use server';

import { z } from 'zod';
import { action, must, UserError } from '@/lib/action';
import { emailStatus, sendWithResend } from '@/lib/email';

const s = z.object({
  display_name: z.string().trim().max(80).nullable(),
  company: z.string().trim().max(120).nullable(),
  email_subject_he: z.string().trim().min(1).max(250),
  email_body_he: z.string().trim().min(1).max(5000),
  email_subject_en: z.string().trim().min(1).max(250),
  email_body_en: z.string().trim().min(1).max(5000),
  email_signature: z.string().trim().max(1000).nullable(),
  default_tiers: z.array(z.number().int().min(1).max(100000)).min(1).max(8),
});

export async function saveSettings(input: z.infer<typeof s>) {
  return action(async ({ supabase, user }) => {
    const v = s.parse(input);
    const default_tiers = [...new Set(v.default_tiers)].sort((a, b) => a - b);
    must(await supabase.from('user_settings').upsert({ user_id: user.id, ...v, default_tiers }));
  });
}

/** שולח מייל בדיקה כדי לוודא שההגדרות של Resend עובדות (ללא ספקים, ללא קבצים) */
export async function sendTestEmail() {
  return action(async ({ user }) => {
    const st = emailStatus();
    if (!st.ready) throw new UserError(st.problem ?? 'Resend לא מוגדר');
    const to = st.sandbox ? st.testTo! : user.email ?? '';
    if (!to) throw new UserError('לא נמצאה כתובת נמען');
    await sendWithResend({
      to: [to], subject: 'AMS RFQ – בדיקת שליחה',
      text: 'זהו מייל בדיקה מהמערכת. אם הגיע אליך, השליחה דרך Resend מוגדרת נכון.',
    });
    return to;
  });
}
