'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/format';

export const MAX_TIERS = 8;
const PRESETS: { label: string; tiers: number[] }[] = [
  { label: '1 · 5 · 10', tiers: [1, 5, 10] },
  { label: '10 · 25 · 50', tiers: [10, 25, 50] },
  { label: '10 · 50 · 100', tiers: [10, 50, 100] },
  { label: '5 · 10 · 20 · 40 · 80', tiers: [5, 10, 20, 40, 80] },
];

/** ממיין, מסיר כפילויות וערכים לא תקינים */
export const cleanTiers = (xs: number[]) =>
  [...new Set(xs.filter((n) => Number.isInteger(n) && n >= 1 && n <= 100000))].sort((a, b) => a - b).slice(0, MAX_TIERS);

/** עורך מדרגות כמות: כל מספר חופשי, בלי סדרה קבועה. אפשר להקליד כמה מספרים ביחד ("10 50 100") */
export default function TierEditor({ value, onChange, compact }: { value: number[]; onChange: (t: number[]) => void; compact?: boolean }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const nums = draft.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (!nums.length) return;
    onChange(cleanTiers([...value, ...nums]));
    setDraft('');
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-sm font-medium text-brand-dark" dir="ltr">
            {t}
            <button type="button" aria-label={`הסרת ${t}`} className="rounded-full hover:bg-white/70" disabled={value.length <= 1} onClick={() => onChange(value.filter((x) => x !== t))}><X size={13} /></button>
          </span>
        ))}
        {value.length < MAX_TIERS && (
          <input className="input w-36 py-1" dir="ltr" inputMode="numeric" placeholder="הוספת כמות…" aria-label="הוספת מדרגה" value={draft}
            onChange={(e) => setDraft(e.target.value)} onBlur={add}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }} />
        )}
      </div>
      {!compact && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-ink/50">מוכנים:</span>
          {PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => onChange(p.tiers)}
              className={cn('rounded-md border border-line px-2 py-0.5 hover:bg-paper', p.tiers.join() === value.join() && 'border-brand text-brand')} dir="ltr">{p.label}</button>
          ))}
        </div>
      )}
      <p className="text-xs text-ink/50">מספר מערכות בכל מדרגה. אפשר כל מספר, עד {MAX_TIERS} מדרגות. פחות מדרגות = קובץ קל יותר לספק ותשובות מהירות יותר.</p>
    </div>
  );
}
