import Link from 'next/link';

export default function Home() {
  return (
    <section className="rounded-3xl bg-slate-950 px-6 py-12 text-white shadow-xl sm:px-10">
      <p className="mb-3 text-sm font-semibold uppercase tracking-[0.22em] text-cyan-300">
        MegaStore · Fase 2
      </p>
      <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
        Sistema de Gestión de Órdenes omnicanal
      </h1>
      <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
        Backbone navegable para que cada módulo agregue su flujo completo de API,
        persistencia y experiencia web sin bloquear a los demás equipos.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link className="rounded-xl bg-cyan-400 px-5 py-3 font-semibold text-slate-950" href="/products">
          Ir al catálogo
        </Link>
        <Link className="rounded-xl border border-slate-600 px-5 py-3 font-semibold" href="/system/health">
          Estado del sistema
        </Link>
      </div>
    </section>
  );
}
