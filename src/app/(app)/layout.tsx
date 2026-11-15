import { redirect } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { createClient } from '@/lib/supabase/server';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // שתי השאילתות במקביל (קודם רצו אחת אחרי השנייה בכל מעבר בין דפים)
  const [{ count }, { data: s }] = await Promise.all([
    supabase.from('categories').select('*', { count: 'exact', head: true }),
    supabase.from('user_settings').select('display_name').maybeSingle(),
  ]);
  // יוצר הגדרות וקטגוריות ברירת מחדל בכניסה הראשונה (פעולה אידמפוטנטית)
  if (!count) await supabase.rpc('seed_defaults');

  return (
    <AppShell user={{ email: user.email ?? '', name: s?.display_name ?? '' }}>{children}</AppShell>
  );
}
