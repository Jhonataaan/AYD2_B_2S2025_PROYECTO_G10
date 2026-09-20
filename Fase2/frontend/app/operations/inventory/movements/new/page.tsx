'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { RoleGuard } from '../../../../features/auth';
import {
  ALL_LOCATION_IDS,
  useCreateInventoryMovement,
} from '../../../../features/inventory';
import type { MovementType } from '../../../../features/inventory';

const TYPE_HELP: Record<MovementType, string> = {
  INBOUND: 'Ingreso de unidades (compra, devolución de proveedor, traslado entrante).',
  OUTBOUND: 'Salida de unidades (venta, despacho, traslado saliente). Se resta automáticamente.',
  ADJUSTMENT: 'Corrección de conteo físico. Puede ser positiva o negativa.',
};

export default function NewInventoryMovementPage() {
  return (
    <RoleGuard allowedRoles={['INVENTORY', 'LOGISTICS', 'ADMIN']}>
      <NewMovementForm />
    </RoleGuard>
  );
}

function NewMovementForm() {
  const router = useRouter();
  const { createMovement, isSubmitting, error, reset } =
    useCreateInventoryMovement();

  const [skuId, setSkuId] = useState('');
  const [locationId, setLocationId] = useState(ALL_LOCATION_IDS[0]);
  const [type, setType] = useState<MovementType>('INBOUND');
  const [quantityInput, setQuantityInput] = useState('1');
  const [reason, setReason] = useState('');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSuccessMessage(null);
    setValidationError(null);

    const parsedQuantity = Number(quantityInput);

    if (type === 'ADJUSTMENT' && parsedQuantity === 0) {
      setValidationError(
        'La cantidad de un ajuste no puede ser 0. Usa un valor positivo para aumentar el físico o negativo para reducirlo.',
      );
      return;
    }

    // INBOUND/OUTBOUND: el operador siempre escribe una magnitud positiva;
    // el signo lo aplica el tipo de movimiento, no el operador.
    // ADJUSTMENT: el valor con signo viene directo del campo Cantidad.
    const quantity =
      type === 'ADJUSTMENT' ? parsedQuantity : Math.abs(parsedQuantity);

    try {
      const movement = await createMovement({
        skuId: skuId.trim(),
        locationId,
        type,
        quantity,
        reason: reason.trim(),
      });
      setSuccessMessage(
        `Movimiento registrado. Físico resultante en ${movement.locationId}: ${movement.physicalAfter}.`,
      );
      setReason('');
    } catch {
      // El mensaje de error ya queda expuesto por el hook (error).
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/operations/inventory" className="hover:text-slate-900 transition">
          Inventario
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">Nuevo movimiento</span>
      </nav>

      <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6">
        <h1 className="text-xl font-black text-slate-900">
          Registrar entrada, salida o ajuste
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Cada movimiento queda auditado con tu usuario, fecha UTC y un
          identificador de correlación. Reenviar el mismo formulario (doble
          clic, reintento de red) no duplica el efecto sobre el stock.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
            SKU (UUID o código)
          </label>
          <input
            type="text"
            required
            value={skuId}
            onChange={(event) => setSkuId(event.target.value)}
            placeholder="ej. NV-PRO-4821-BLK"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Ubicación
            </label>
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              {ALL_LOCATION_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Tipo de movimiento
            </label>
            <select
              value={type}
              onChange={(event) => setType(event.target.value as MovementType)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="INBOUND">Entrada</option>
              <option value="OUTBOUND">Salida</option>
              <option value="ADJUSTMENT">Ajuste</option>
            </select>
          </div>
        </div>
        <p className="-mt-3 text-xs text-slate-500">{TYPE_HELP[type]}</p>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Cantidad
          </label>
          <input
            type="number"
            min={type === 'ADJUSTMENT' ? undefined : 1}
            required
            value={quantityInput}
            onChange={(event) => setQuantityInput(event.target.value)}
            placeholder={
              type === 'ADJUSTMENT'
                ? 'Ej: -5 para reducir, 5 para aumentar'
                : undefined
            }
            className="mt-1 w-full max-w-xs rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          {type === 'ADJUSTMENT' && (
            <p className="mt-1 text-xs text-slate-500">
              Un valor negativo reduce el físico (ej. merma detectada en
              conteo); uno positivo lo aumenta.
            </p>
          )}
        </div>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Motivo
          </label>
          <input
            type="text"
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="ej. Recepción de proveedor OC-2045"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
          />
        </div>

        {(validationError || error) && (
          <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
            {validationError || error}
          </p>
        )}
        {successMessage && (
          <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700">
            {successMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            {isSubmitting ? 'Registrando…' : 'Registrar movimiento'}
          </button>
          <button
            type="button"
            onClick={() => {
              reset();
              setSuccessMessage(null);
              router.push('/operations/inventory');
            }}
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Volver al inventario
          </button>
          {skuId && (
            <Link
              href={`/operations/inventory/${encodeURIComponent(skuId.trim())}`}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 hover:underline"
            >
              Ver historial de este SKU →
            </Link>
          )}
        </div>
      </form>
    </div>
  );
}
