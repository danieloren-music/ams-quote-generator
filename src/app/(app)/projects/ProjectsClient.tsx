'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import Modal from '@/components/Modal';
import TierEditor from '@/components/TierEditor';
import { Badge, Empty, PageHeader } from '@/components/ui';
import { useAction } from '@/components/useAction';
import { dateHe } from '@/lib/format';
import { STATUS_LABELS, STATUS_TONES, type Customer, type Project } from '@/lib/types';
import { createProject } from './actions';

export default function ProjectsClient({ projects, customers, defaultTiers, initialCreateOpen = false }: { projects: (Project & { items: number })[]; customers: Pick<Customer, 'id' | 'name'>[]; defaultTiers: number[]; initialCreateOpen?: boolean }) {
  const [tiers, setTiers] = useState<number[]>(defaultTiers);
  const [open, setOpen] = useState(initialCreateOpen);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [custFilter, setCustFilter] = useState('all');
  const [f, setF] = useState({ name: '', customer_id: '', description: '' });
  const [newCust, setNewCust] = useState<string | null>(null);
  const { run, pending, router } = useAction();
  const list = projects.filter((p) => (status === 'all' || p.status === status) && (custFilter === 'all' || p.customer_id === custFilter) && (!q || (p.name + (p.customer ?? '')).toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <PageHeader title="פרויקטים" subtitle="כל הצעות המחיר שלך במקום אחד" actions={<button className="btn" onClick={() => setOpen(true)}><Plus size={16} /> פרויקט חדש</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search size={16} className="absolute start-3 top-2.5 text-ink/40" />
          <input className="input ps-9" placeholder="חיפוש פרויקט או לקוח…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={custFilter} onChange={(e) => setCustFilter(e.target.value)} aria-label="סינון לפי לקוח">
          <option value="all">כל הלקוחות</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="סינון לפי סטטוס">
          <option value="all">כל הסטטוסים</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {!list.length ? (
        <Empty title={projects.length ? 'לא נמצאו פרויקטים' : 'עדיין אין פרויקטים'} hint="פרויקט חדש מתחיל בהעלאת BOM">
          {!projects.length && <button className="btn" onClick={() => setOpen(true)}><Plus size={16} /> פרויקט חדש</button>}
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="card block p-5 transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{p.name}</h3>
                <Badge tone={STATUS_TONES[p.status]}>{STATUS_LABELS[p.status]}</Badge>
              </div>
              <p className="mt-1 text-sm text-brand">{p.customer || 'ללא לקוח'}</p>
              {p.description && <p className="mt-2 line-clamp-2 text-sm text-ink/60">{p.description}</p>}
              <p className="mt-4 text-xs text-ink/50">{p.items} פריטים · נוצר {dateHe(p.created_at)}</p>
            </Link>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="פרויקט חדש"
        footer={<><button className="btn-ghost" onClick={() => setOpen(false)}>ביטול</button>
          <button className="btn" disabled={pending || !f.name.trim()} onClick={() => run(() => createProject({ name: f.name, customer_id: newCust?.trim() ? null : (f.customer_id || null), customer_name: newCust?.trim() || null, description: f.description || null, tiers }), {
            ok: 'הפרויקט נוצר', refresh: false, onDone: (id) => { if (id) router.push(`/projects/${id}`); },
          })}>יצירה</button></>}>
        <div className="space-y-4">
          <div><label className="label" htmlFor="pn">שם הפרויקט / מק"ט</label><input id="pn" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></div>
          <div>
            <label className="label" htmlFor="pc">לקוח</label>
            <select id="pc" className="input" value={f.customer_id} onChange={(e) => setF({ ...f, customer_id: e.target.value })}>
              <option value="">{customers.length ? 'ללא לקוח' : 'עדיין אין לקוחות, הוסיפו למטה'}</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {newCust === null ? (
              <p className="mt-1.5 flex items-center gap-3 text-xs">
                <button type="button" className="text-brand hover:underline" onClick={() => setNewCust('')}>+ לקוח חדש</button>
                <Link href="/customers" className="text-ink/50 hover:underline">ניהול לקוחות</Link>
              </p>
            ) : (
              <div className="mt-2 flex gap-2">
                <input className="input" placeholder="שם הלקוח החדש" value={newCust} onChange={(e) => setNewCust(e.target.value)} autoFocus />
                <span className="self-center text-xs text-ink/50">הלקוח ייווצר וישויך אוטומטית בעת יצירת הפרויקט</span>
                <button type="button" className="btn-ghost" onClick={() => setNewCust(null)}>ביטול</button>
              </div>
            )}
          </div>
          <div><label className="label" htmlFor="pd">תיאור וייעוד הפרויקט</label><textarea id="pd" className="input" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <div><span className="label">מדרגות כמות (מספר מערכות)</span><TierEditor value={tiers} onChange={setTiers} /></div>
        </div>
      </Modal>
    </>
  );
}
