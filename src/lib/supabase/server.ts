import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { asSessionCookie } from './session';
import { getSupabaseConfig } from './config';

export async function createClient() {
  const { url, anonKey } = getSupabaseConfig();
  const cookieStore = await cookies();
  return createServerClient(
    url,
    anonKey,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, asSessionCookie(value, options)));
          } catch {
            // נקרא מ-Server Component; ה-middleware מרענן את ה-session
          }
        },
      },
    }
  );
}
