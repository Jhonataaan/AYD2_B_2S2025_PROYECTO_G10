'use client';

import { useState, type FormEvent } from 'react';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { useNotificationPreferences } from '../hooks/use-notification-preferences';
import type {
  NotificationPreferences,
  NotificationPreferencesInput,
} from '../model/notifications.types';

const CHANNEL_OPTIONS: {
  key: keyof NotificationPreferencesInput;
  title: string;
  description: string;
}[] = [
  {
    key: 'email',
    title: 'Correo electrónico',
    description: 'Recibe avisos en el correo asociado a tu cuenta.',
  },
  {
    key: 'sms',
    title: 'SMS',
    description:
      'Recibe avisos por mensaje de texto si tienes un teléfono registrado.',
  },
  {
    key: 'push',
    title: 'Notificaciones push',
    description:
      'Canal de prueba lógico; todavía no requiere un dispositivo registrado.',
  },
];

export function NotificationPreferencesCard() {
  const {
    preferences,
    isLoading,
    error,
    refetch,
    save,
    isSaving,
    saveError,
    isSaved,
    resetSave,
  } = useNotificationPreferences();

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-slate-900">
          Preferencias de notificación
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Estas preferencias se consultan al procesar cada notificación. El envío
          de esta fase se realiza mediante el simulador de mensajería.
        </p>
      </div>

      {isLoading ? (
        <div
          className="animate-pulse space-y-3"
          aria-label="Cargando preferencias"
        >
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-16 rounded-lg border border-slate-100 bg-slate-100"
            />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <span>
            {getApiErrorMessage(error, 'No fue posible cargar tus preferencias.')}
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="font-semibold underline underline-offset-2"
          >
            Reintentar
          </button>
        </div>
      ) : preferences ? (
        <NotificationPreferencesForm
          key={preferences.updatedAt ?? 'defaults'}
          preferences={preferences}
          save={save}
          isSaving={isSaving}
          saveError={saveError}
          isSaved={isSaved}
          resetSave={resetSave}
        />
      ) : null}
    </section>
  );
}

interface NotificationPreferencesFormProps {
  preferences: NotificationPreferences;
  save: (
    preferences: NotificationPreferencesInput,
  ) => Promise<NotificationPreferences>;
  isSaving: boolean;
  saveError: string | null;
  isSaved: boolean;
  resetSave: () => void;
}

function NotificationPreferencesForm({
  preferences,
  save,
  isSaving,
  saveError,
  isSaved,
  resetSave,
}: NotificationPreferencesFormProps) {
  const [draft, setDraft] = useState<NotificationPreferencesInput>(() => ({
    email: preferences.email,
    sms: preferences.sms,
    push: preferences.push,
  }));
  const hasChanges =
    draft.email !== preferences.email ||
    draft.sms !== preferences.sms ||
    draft.push !== preferences.push;

  function updateChannel(
    channel: keyof NotificationPreferencesInput,
    enabled: boolean,
  ) {
    resetSave();
    setDraft((current) => ({ ...current, [channel]: enabled }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasChanges || isSaving) return;

    void save(draft).catch(() => undefined);
  }

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={isSaving} className="space-y-3">
        <legend className="sr-only">
          Canales de notificación habilitados
        </legend>
        {CHANNEL_OPTIONS.map((option) => (
          <label
            key={option.key}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 transition hover:border-slate-300 hover:bg-slate-50 has-[:disabled]:cursor-wait has-[:disabled]:opacity-70"
          >
            <input
              type="checkbox"
              checked={draft[option.key]}
              onChange={(event) =>
                updateChannel(option.key, event.currentTarget.checked)
              }
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-900">
                {option.title}
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                {option.description}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      {saveError && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
        >
          {saveError}
        </p>
      )}
      {isSaved && (
        <p role="status" className="mt-4 text-sm font-medium text-emerald-700">
          Tus preferencias se actualizaron.
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {preferences.updatedAt
            ? `Última actualización: ${formatDate(preferences.updatedAt)}`
            : 'Se aplican los valores predeterminados hasta que los cambies.'}
        </p>
        <button
          type="submit"
          disabled={!hasChanges || isSaving}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {isSaving ? 'Guardando…' : 'Guardar preferencias'}
        </button>
      </div>
    </form>
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('es-GT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
