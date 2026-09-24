'use client';

import { useEffect, useState } from 'react';

type HealthState = 'checking' | 'healthy' | 'unavailable';

export default function SystemHealthPage() {
  const [state, setState] = useState<HealthState>('checking');

  useEffect(() => {
    fetch('/api/health/ready', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error('API unavailable');
        setState('healthy');
      })
      .catch(() => setState('unavailable'));
  }, []);

  const label = state === 'healthy' ? 'API y base de datos disponibles' : state === 'unavailable' ? 'Servicio no disponible' : 'Comprobando…';
  const indicator = state === 'healthy' ? 'bg-emerald-500' : state === 'unavailable' ? 'bg-red-500' : 'bg-amber-400';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-sm font-semibold uppercase tracking-wider text-cyan-700">Plataforma</p>
      <h1 className="mt-2 text-3xl font-bold">Estado del sistema</h1>
      <p className="mt-4 text-slate-600">Verificación de disponibilidad de la API y PostgreSQL.</p>
      <div className="mt-6 inline-flex items-center gap-3 rounded-xl bg-slate-100 px-4 py-3 font-semibold">
        <span className={`h-3 w-3 rounded-full ${indicator}`} />
        {label}
      </div>
    </section>
  );
}
