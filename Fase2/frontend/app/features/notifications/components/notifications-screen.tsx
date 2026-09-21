import { NotificationHistoryCard } from './notification-history-card';
import { NotificationPreferencesCard } from './notification-preferences-card';

export function NotificationsScreen() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
          Mi cuenta
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Notificaciones
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Administra los canales que prefieres y revisa el historial de avisos
          relacionados con tus órdenes.
        </p>
      </header>

      <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-4 py-3 text-xs leading-5 text-blue-900">
        Las notificaciones se procesan de forma asíncrona. “Aceptada por el
        proveedor” indica que el simulador recibió la solicitud; no confirma que
        hayas leído el mensaje.
      </div>

      <NotificationPreferencesCard />
      <NotificationHistoryCard />
    </div>
  );
}
