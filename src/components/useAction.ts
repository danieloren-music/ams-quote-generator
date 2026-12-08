'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from '@/lib/toast';
import { beginActivity } from '@/lib/activity';
import type { Res } from '@/lib/action';

/** מריץ Server Action, מציג הודעה ומרענן את הדף */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<Res<T>>, opts?: { ok?: string; onDone?: (data?: T) => void; refresh?: boolean }) =>
    start(async () => {
      const finishActivity = beginActivity();
      try {
        const r = await fn();
        if (!r.ok) return toast(r.error, 'error');
        if (opts?.ok) toast(opts.ok);
        if (opts?.refresh !== false) router.refresh();
        opts?.onDone?.(r.data);
      } catch (error) {
        console.error('Server action failed', error);
        toast(error instanceof Error && error.message ? error.message : 'הפעולה נכשלה. בדקו את החיבור ונסו שוב.', 'error');
      } finally {
        finishActivity();
      }
    });
  return { run, pending, router };
}
