import Link from 'next/link';
import { ModulePlaceholder } from '../ui/module-placeholder';

export default function AdminPage() {
  return (
    <div className="space-y-4">
      <ModulePlaceholder eyebrow="Administración" title="Configuración operativa" description="Usuarios, roles, ubicaciones, catálogo y parámetros del sistema." />
      <Link className="inline-flex rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white" href="/admin/simulators">
        Abrir simuladores externos
      </Link>
    </div>
  );
}
