import { PageHeader } from '@/components/ui';
import { cleanRfqBody, emailStatus } from '@/lib/email';
import { createClient } from '@/lib/supabase/server';
import SettingsForm from './SettingsForm';

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: s } = await supabase.from('user_settings').select('*').maybeSingle();
  return (
    <>
      <PageHeader title="הגדרות" subtitle="פרופיל ותבניות מייל לבקשות מחיר" />
      <SettingsForm email={user?.email ?? ''} mail={emailStatus()} geminiOk={!!process.env.GEMINI_API_KEY}
        init={{
          display_name: s?.display_name ?? '', company: s?.company ?? '',
          email_subject_he: s?.email_subject_he ?? '', email_body_he: cleanRfqBody(s?.email_body_he ?? ''),
          email_subject_en: s?.email_subject_en ?? '', email_body_en: cleanRfqBody(s?.email_body_en ?? ''),
          email_signature: s?.email_signature ?? '',
          default_tiers: (s?.default_tiers as number[] | null)?.length ? (s!.default_tiers as number[]) : [5, 10, 20, 40, 80],
        }} />
    </>
  );
}
