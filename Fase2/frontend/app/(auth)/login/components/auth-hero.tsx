type Benefit = {
  title: string;
  description: string;
  icon: 'sync' | 'location' | 'package';
};

const BENEFITS: Benefit[] = [
  {
    icon: 'sync',
    title: 'Carrito sincronizado entre web, tienda y atención telefónica',
    description: 'Mantiene tu estado de compra compartido sin perder tus productos.',
  },
  {
    icon: 'location',
    title: 'Direcciones y opciones de entrega guardadas',
    description: 'Opciones de despacho rápido y centros de distribución integrados.',
  },
  {
    icon: 'package',
    title: 'Seguimiento centralizado de tus pedidos',
    description: 'Visibilidad en tiempo real de tus órdenes y facturación electrónica SAT.',
  },
];

function BenefitIcon({ kind }: { kind: Benefit['icon'] }) {
  const paths = {
    sync: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
    location:
      'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z',
    package: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  } as const;

  return (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
      <path d={paths[kind]} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

export function AuthHero() {
  return (
    <section className="max-w-[650px] space-y-7 lg:col-span-7" aria-labelledby="auth-title">
      <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
        <span aria-hidden="true">✦</span>
        Compra omnicanal
      </div>

      <h1 id="auth-title" className="max-w-[610px] text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">
        Tu compra continúa donde la dejaste
      </h1>

      <p className="max-w-[620px] text-base leading-relaxed text-slate-600 sm:text-lg">
        Identifícate para recuperar tu carrito, direcciones y preferencias desde cualquier canal de MegaStore.
      </p>

      <ul className="space-y-4 pt-2">
        {BENEFITS.map((benefit) => (
          <li key={benefit.title} className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 shadow-sm">
              <BenefitIcon kind={benefit.icon} />
            </span>
            <span className="pt-0.5">
              <strong className="block text-sm font-semibold text-slate-900 sm:text-base">{benefit.title}</strong>
              <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 sm:text-sm">{benefit.description}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
