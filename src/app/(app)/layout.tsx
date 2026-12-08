import { redirect } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { createClient } from '@/lib/supabase/server';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // שתי השאילתות במקביל (קודם רצו אחת אחרי השנייה בכל מעבר בין דפים)
  const [categories, settings] = await Promise.all([
    supabase.from('categories').select('*', { count: 'exact', head: true }),
    supabase.from('user_settings').select('display_name').maybeSingle(),
  ]);
  if (categories.error || settings.error) {
    const error = categories.error ?? settings.error;
    console.error('load user defaults', error.code, error.message);
    throw new Error('Could not load user settings and categories.');
  }
  // יוצר הגדרות וקטגוריות ברירת מחדל בכניסה הראשונה (פעולה אידמפוטנטית)
  if (!categories.count) {
    const { error } = await supabase.rpc('seed_defaults');
    if (error) {
      console.error('seed defaults', error.code, error.message);
      throw new Error('Could not initialize default user settings and categories.');
    }
  }

  return (
    <AppShell user={{ email: user.email ?? '', name: settings.data?.display_name ?? '' }}>{children}</AppShell>
  );
}
