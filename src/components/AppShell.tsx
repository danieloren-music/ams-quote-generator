'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Bot, FolderKanban, LayoutDashboard, LogOut, Menu, Moon, Settings, Sun, Truck, Users, X, type LucideIcon } from 'lucide-react';
import { signOut } from '@/app/login/actions';
import { cn, initials } from '@/lib/format';
import ActivityIndicator from './ActivityIndicator';
import Toaster from './Toaster';

const NAV: { href: string; label: string; icon: LucideIcon; hint?: string }[] = [
  { href: '/', label: 'לוח בקרה', icon: LayoutDashboard },
  { href: '/ai-mode', label: 'BOMY', icon: Bot, hint: 'AI' },
  { href: '/projects', label: 'פרויקטים', icon: FolderKanban },
  { href: '/customers', label: 'לקוחות', icon: Users },
  { href: '/suppliers', label: 'ספקים וקטגוריות', icon: Truck },
  { href: '/settings', label: 'הגדרות', icon: Settings },
];

export default function AppShell({ user, children, initialTheme }: { user: { email: string; name: string }; children: React.ReactNode; initialTheme: 'light' | 'dark' }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(initialTheme === 'dark');
  const isBomy = path.startsWith('/ai-mode');
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `ams-theme=${next ? 'dark' : 'light'}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  };
  const themeToggle = (compact = false) => (
    <button type="button" onClick={toggleTheme} title={darkMode ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'}
      aria-label={darkMode ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'}
      className={compact ? 'rounded-md p-2 text-white/75 hover:bg-navy-soft hover:text-white' : 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/75 transition-colors hover:bg-navy-soft hover:text-white'}>
      {darkMode ? <Sun size={17} /> : <Moon size={17} />}
      {!compact && <span>{darkMode ? 'מצב בהיר' : 'מצב כהה'}</span>}
    </button>
  );

  const sidebar = (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex items-center gap-2 px-5 py-5">
        <img src="/ams-logo.jpg" alt="AMS" width="40" height="40" className="rounded-lg bg-white p-0.5 object-contain" />
        <div>
          <p className="text-sm font-bold leading-none">AMS RFQ</p>
          <p className="mt-1 text-[11px] text-white/50">ניהול רכש והצעות מחיר</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-2">
        {NAV.map(({ href, label, icon: Icon, hint }) => (
          <Link key={href} href={href} onClick={() => setOpen(false)}
            className={cn('flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
              active(href) ? 'bg-brand text-white' : 'text-white/70 hover:bg-navy-soft hover:text-white')}>
            <Icon size={18} />
            <span className="flex-1">{label}</span>
            {hint && <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">{hint}</span>}
          </Link>
        ))}
      </nav>
      <div className="border-t border-navy-line p-3">
        <div className="mb-2">{themeToggle()}</div>
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold">{initials(user.name || user.email)}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.name || user.email.split('@')[0]}</p>
            <p className="truncate text-[11px] text-white/50" dir="ltr">{user.email}</p>
          </div>
          <form action={signOut}>
            <button className="rounded-md p-2 text-white/60 hover:bg-navy-soft hover:text-white" title="התנתקות" aria-label="התנתקות"><LogOut size={16} /></button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">{sidebar}</aside>
      <div className="flex items-center justify-between bg-navy px-4 py-3 text-white lg:hidden">
        <span className="flex items-center gap-2 font-bold"><img src="/ams-logo.jpg" alt="AMS" width="30" height="30" className="rounded bg-white p-0.5 object-contain" />AMS RFQ</span>
        <div className="flex items-center">
          {themeToggle(true)}
          <button onClick={() => setOpen(true)} aria-label="תפריט" className="rounded-md p-2 hover:bg-navy-soft"><Menu size={22} /></button>
        </div>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-64">
            <button className="absolute end-2 top-2 z-10 text-white" onClick={() => setOpen(false)} aria-label="סגירה"><X size={20} /></button>
            {sidebar}
          </div>
        </div>
      )}
      <main className={cn('min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8', isBomy && 'h-[calc(100dvh-3.25rem)] overflow-hidden p-0 sm:p-0 lg:h-screen')}>
        <div key={path} className={cn('page-fade-in mx-auto max-w-7xl', isBomy && 'h-full max-w-none')}>{children}</div>
      </main>
      <ActivityIndicator />
      <Toaster />
    </div>
  );
}
