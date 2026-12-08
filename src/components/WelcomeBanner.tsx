'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, X } from 'lucide-react';

export default function WelcomeBanner({ name }: { name: string }) {
  const [visible, setVisible] = useState(true);
  const router = useRouter();

  useEffect(() => {
    window.history.replaceState(window.history.state, '', '/');
  }, []);

  if (!visible) return null;

  return (
    <div className="welcome-fade mb-6 flex items-start gap-3 rounded-xl border border-brand/20 bg-brand-soft p-4 text-brand-dark" role="status">
      <Sparkles size={20} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">ברוך הבא, {name}</p>
        <p className="mt-1 text-sm text-ink/70">שמחים לראות אותך. אפשר להתחיל מהפרויקטים או להמשיך בטיפול בבקשות המחיר.</p>
      </div>
      <button
        className="icon-btn h-7 w-7 shrink-0"
        aria-label="סגירת הודעת ברוכים הבאים"
        onClick={() => {
          setVisible(false);
          router.replace('/', { scroll: false });
        }}
      >
        <X size={15} />
      </button>
    </div>
  );
}
