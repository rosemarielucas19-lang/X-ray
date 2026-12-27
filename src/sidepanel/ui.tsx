import type { ReactNode } from 'react';

export function Message({
  tone,
  children,
}: {
  tone: 'info' | 'ok' | 'error';
  children: ReactNode;
}) {
  const styles = {
    info: 'border-slate-200 bg-slate-50 text-slate-700',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    error: 'border-rose-200 bg-rose-50 text-rose-800',
  } as const;
  return <div className={`rounded-md border px-3 py-2 text-xs ${styles[tone]}`}>{children}</div>;
}

export function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="card space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
