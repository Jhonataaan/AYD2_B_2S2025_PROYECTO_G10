const actors = ['PayKlik', 'LogiExpress', 'SAT', 'ERP-Core', 'POS', 'Mensajería'];

export default function SimulatorsPage() {
  return (
    <section>
      <p className="text-sm font-semibold uppercase tracking-wider text-cyan-700">Administración</p>
      <h1 className="mt-2 text-3xl font-bold">Simuladores externos</h1>
      <p className="mt-3 text-slate-600">Punto de acceso reservado para configurar respuestas normales, demoras y fallos controlados.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {actors.map((actor) => (
          <article key={actor} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-bold">{actor}</h2>
            <p className="mt-2 text-sm text-slate-500">Pendiente de implementación por el ticket propietario.</p>
          </article>
        ))}
      </div>
    </section>
  );
}
