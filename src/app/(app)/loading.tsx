/** מוצג מיד בזמן שדף נטען, כדי שהמעבר בין מסכים ירגיש מיידי */
export default function Loading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="טוען">
      <div className="h-8 w-56 rounded-lg bg-line" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-24 rounded-xl bg-line/70" /><div className="h-24 rounded-xl bg-line/70" /><div className="h-24 rounded-xl bg-line/70" />
      </div>
      <div className="h-64 rounded-xl bg-line/60" />
    </div>
  );
}
