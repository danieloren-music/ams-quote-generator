'use client';

import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { isActivityActive } from '@/lib/activity';

export default function ActivityIndicator() {
  const [active, setActive] = useState(isActivityActive);

  useEffect(() => {
    const handleActivity = (event: Event) => {
      setActive((event as CustomEvent<{ active: boolean }>).detail.active);
    };
    window.addEventListener('app-activity', handleActivity);
    return () => window.removeEventListener('app-activity', handleActivity);
  }, []);

  if (!active) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center" role="status" aria-live="polite">
      <div className="flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm text-white shadow-lg">
        <LoaderCircle size={16} className="animate-spin" />
        מבצע את הבקשה…
      </div>
    </div>
  );
}
