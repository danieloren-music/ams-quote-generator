'use client';

import { useEffect, useState } from 'react';
import { Archive, CheckCircle2, CircleAlert, CircleDot, FileCheck2, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/format';
import type { ToastKind } from '@/lib/toast';

interface T { id: number; msg: string; kind: ToastKind }

const TONES: Record<ToastKind, string> = {
  ok: 'bg-green-600',
  error: 'bg-red-600',
  active: 'bg-blue-600',
  quoted: 'bg-indigo-600',
  won: 'bg-emerald-600',
  lost: 'bg-orange-600',
  archived: 'bg-slate-600',
};

export default function Toaster() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    let n = 0;
    const h = (e: Event) => {
      const { msg, kind } = (e as CustomEvent).detail;
      const id = ++n;
      setItems((s) => [...s, { id, msg, kind }]);
      setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 4000);
    };
    window.addEventListener('app-toast', h);
    return () => window.removeEventListener('app-toast', h);
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-4 start-4 z-[60] flex flex-col gap-2" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} role="status" className={cn('pointer-events-auto flex items-center gap-2 rounded-lg px-4 py-3 text-sm text-white shadow-lg', TONES[t.kind])}>
          {t.kind === 'error' ? <XCircle size={16} /> : t.kind === 'lost' ? <CircleAlert size={16} /> : t.kind === 'archived' ? <Archive size={16} /> : t.kind === 'quoted' ? <FileCheck2 size={16} /> : t.kind === 'active' ? <CircleDot size={16} /> : <CheckCircle2 size={16} />}
          <span>{t.msg}</span>
          <button type="button" className="ms-2 rounded p-1 text-white/80 hover:bg-white/15 hover:text-white" aria-label="סגירת הודעה" onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))}>
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
