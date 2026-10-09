'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';
import type { CreditApplicationResult } from '../../../checkout/types';

interface CreditEvaluationPanelProps {
  orderId: string;
  onRefreshOrder: () => void;
}

export function CreditEvaluationPanel({
  orderId,
  onRefreshOrder,
}: CreditEvaluationPanelProps) {
  const router = useRouter();
  const [application, setApplication] = useState<CreditApplicationResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [pollCount, setPollCount] = useState(0);

  const isMountedRef = useRef(true);

  // Consulta el estado de la solicitud de crédito en el backend
  const fetchStatus = async (manual: boolean = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const res = await apiClient.get<CreditApplicationResult | null>(
        `/checkouts/orders/${encodeURIComponent(orderId)}/credit-application`,
      );
      if (!isMountedRef.current) return;
      setApplication(res.data);

      // Si el estado es terminal en crédito, notificar para refrescar orden
      if (res.data?.status === 'APPROVED') {
        onRefreshOrder();
      }
    } catch {
      // Ignorar fallas transitorias de consulta
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        if (manual) setIsRefreshing(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    void fetchStatus();

    // Polling acotado: cada 4 segundos, máximo 8 intentos (32s), se detiene en estado terminal
    const interval = setInterval(() => {
      setPollCount((prev) => {
        if (prev >= 8 || application?.status === 'APPROVED' || application?.status === 'REJECTED') {
          clearInterval(interval);
          return prev;
        }
        void fetchStatus();
        return prev + 1;
      });
    }, 4000);

    return () => {
      isMountedRef.current = false;
      clearInterval(interval);
    };
  }, [orderId, application?.status]);

  // Cambiar modalidad a PayKlik en caso de rechazo o decisión del cliente
  const handleSwitchToPayklik = async () => {
    if (isSwitching) return;
    setIsSwitching(true);
    setSwitchError(null);

    try {
      await apiClient.post(
        `/checkouts/orders/${encodeURIComponent(orderId)}/switch-to-payklik`,
      );
      // Actualiza la orden en el padre para transicionar a PENDING_PAYMENT
      onRefreshOrder();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || err.message
        : (err as Error).message || 'Error al cambiar la modalidad de pago.';
      setSwitchError(msg);
    } finally {
      setIsSwitching(false);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-6 text-center space-y-3">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-violet-700 border-t-transparent" />
        <p className="text-xs font-bold text-violet-900">
          Cargando estado de la solicitud de crédito...
        </p>
      </div>
    );
  }

  // Estado: Aprobada
  if (application?.status === 'APPROVED') {
    return (
      <div className="space-y-5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 text-left">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white font-black text-lg">
            ✓
          </div>
          <div>
            <h3 className="text-sm font-bold text-emerald-950">
              ¡Crédito Propio a 30 días Aprobado!
            </h3>
            <p className="text-xs text-emerald-800">
              Tu solicitud ha sido autorizada. Tu orden ya está en proceso de despacho.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-2 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Modalidad de pago:</span>
            <span className="font-bold text-slate-900">Crédito a 30 días</span>
          </div>
          {application.dueAt && (
            <div className="flex justify-between text-slate-600">
              <span>Fecha límite de pago:</span>
              <span className="font-bold text-emerald-800">
                {new Date(application.dueAt).toLocaleDateString('es-GT', {
                  dateStyle: 'long',
                })}
              </span>
            </div>
          )}
          <div className="flex justify-between text-slate-600">
            <span>Plazo:</span>
            <span className="font-medium text-slate-800">30 días calendario sin intereses</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <Link
            href={`/orders/${orderId}`}
            className="flex-1 text-center rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-emerald-900 transition shadow-sm"
          >
            Ver Detalle del Pedido →
          </Link>
        </div>
      </div>
    );
  }

  // Estado: Rechazada
  if (application?.status === 'REJECTED') {
    return (
      <div className="space-y-5 rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-left">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white font-bold text-base mt-0.5">
            !
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-amber-950">
              Solicitud de Crédito no Aprobada
            </h3>
            <p className="text-xs text-amber-900 leading-relaxed">
              No fue posible autorizar el crédito de 30 días para esta orden según las políticas crediticias vigentes.
            </p>
            <p className="text-xs font-semibold text-slate-800 pt-1">
              ¡Tu pedido y reserva siguen vigentes! Puedes completar tu compra con tarjeta de crédito o débito a través de PayKlik.
            </p>
          </div>
        </div>

        {switchError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {switchError}
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            onClick={handleSwitchToPayklik}
            disabled={isSwitching}
            className="w-full rounded-xl bg-slate-900 px-5 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSwitching ? (
              <span className="flex items-center justify-center gap-2">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Cambiando a PayKlik...
              </span>
            ) : (
              'Pagar con Tarjeta (PayKlik) →'
            )}
          </button>
        </div>
      </div>
    );
  }

  // Estado: PENDING_EVALUATION (por defecto o en proceso)
  return (
    <div className="space-y-5 rounded-2xl border border-violet-200 bg-violet-50/40 p-6 text-left">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-700 text-white font-bold text-base">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-violet-950">
              Evaluación de Crédito en Proceso
            </h3>
            <span className="rounded-full bg-violet-200 px-2 py-0.5 text-[10px] font-bold text-violet-800">
              Pendiente
            </span>
          </div>
          <p className="text-xs text-violet-900 leading-relaxed">
            Hemos recibido tu orden y estamos verificando tu solicitud de crédito a 30 días. La evaluación es asíncrona y no requiere que recargues la página.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-violet-100 bg-white p-4 space-y-2 text-xs">
        <div className="flex justify-between text-slate-600">
          <span>Modalidad solicitada:</span>
          <span className="font-bold text-violet-900">Compra ahora, paga en 30 días</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Estado del trámite:</span>
          <span className="font-semibold text-violet-700">En revisión automatizada</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Actualización automática:</span>
          <span className="text-slate-500">
            {pollCount < 8 ? 'Activa (consultando...)' : 'En espera'}
          </span>
        </div>
      </div>

      {switchError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {switchError}
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => void fetchStatus(true)}
          disabled={isRefreshing}
          className="w-full sm:w-auto flex-1 rounded-xl border border-violet-200 bg-white px-4 py-2.5 text-xs font-semibold text-violet-900 hover:bg-violet-50 transition shadow-sm disabled:opacity-60"
        >
          {isRefreshing ? 'Actualizando...' : 'Actualizar Estado Manualmente'}
        </button>

        <button
          type="button"
          onClick={handleSwitchToPayklik}
          disabled={isSwitching}
          className="w-full sm:w-auto rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition shadow-sm disabled:opacity-60"
        >
          {isSwitching ? 'Cambiando...' : 'Cambiar a Pagar con Tarjeta'}
        </button>
      </div>
    </div>
  );
}
