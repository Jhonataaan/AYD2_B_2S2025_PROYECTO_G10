'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '../../lib/cart-context';
import { useSession } from '../../features/auth';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';
import type { CheckoutPaymentMode, CheckoutResultDto, DeliveryDetails } from '../types';
import { PaymentModeSelector } from '../components/payment-mode-selector';

export default function CheckoutReviewPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();
  const { cart, isLoading: isCartLoading, refreshCart } = useCart();

  const [delivery, setDelivery] = useState<DeliveryDetails | null>(null);
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [paymentMode, setPaymentMode] = useState<CheckoutPaymentMode>('PAYKLIK');
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConflictError, setIsConflictError] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login?redirect=/checkout/review');
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Recuperar detalles de entrega
    const savedDelivery = sessionStorage.getItem('checkout_delivery_details');
    if (!savedDelivery) {
      router.push('/checkout');
      return;
    }

    try {
      const parsedDelivery = JSON.parse(savedDelivery);
      const savedResId = sessionStorage.getItem('checkout_reservation_id');

      let key = sessionStorage.getItem('checkout_idempotency_key');
      if (!key) {
        key = `idem-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
        sessionStorage.setItem('checkout_idempotency_key', key);
      }

      queueMicrotask(() => {
        setDelivery(parsedDelivery);
        if (savedResId) setReservationId(savedResId);
        setIdempotencyKey(key);
      });
    } catch {
      router.push('/checkout');
      return;
    }
  }, [router]);

  if (authLoading || isCartLoading || !delivery) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 py-8">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-96 rounded-3xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl space-y-8 pb-16 pt-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Tu carrito no contiene productos</h2>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
          >
            Explorar Catálogo
          </Link>
        </div>
      </div>
    );
  }

  const handleConfirmCheckout = async () => {
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setIsConflictError(false);

    try {
      const payload = {
        delivery,
        reservationId: reservationId || undefined,
        channel: 'WEB',
        paymentMode,
      };

      const res = await apiClient.post<CheckoutResultDto>('/checkouts', payload, {
        headers: {
          'idempotency-key': idempotencyKey,
        },
      });

      // Limpieza de claves temporales de checkout
      sessionStorage.removeItem('checkout_delivery_details');
      sessionStorage.removeItem('checkout_reservation_id');
      sessionStorage.removeItem('checkout_reservation_expires_at');
      sessionStorage.removeItem('checkout_idempotency_key');

      // Actualizar estado del carrito en contexto
      await refreshCart();

      // Redirigir según modalidad (crédito responde 202 con orden pendiente)
      const redirectUrl =
        res.data.paymentRedirectUrl ||
        (res.data.paymentMode === 'CREDIT_30_DAYS'
          ? `/orders/${res.data.order.id}`
          : `/orders/${res.data.order.id}/payment`);
      router.push(redirectUrl);
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        const msg =
          err.response?.data?.message ||
          err.response?.data?.detail ||
          err.message ||
          'Error al procesar el checkout.';

        if (status === 409) {
          setIsConflictError(true);
          setErrorMessage(
            msg.includes('reserva') || msg.includes('stock')
              ? `${msg} Por favor revisa la disponibilidad nuevamente.`
              : `Conflicto de reserva de inventario: ${msg}`,
          );
        } else {
          setErrorMessage(msg);
        }
      } else {
        setErrorMessage((err as Error).message || 'Ocurrió un error inesperado al procesar la orden.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16 pt-2">
      {/* Navegación de migas */}
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/cart" className="hover:text-slate-900 transition">
          Carrito
        </Link>
        <span>/</span>
        <Link href="/checkout" className="hover:text-slate-900 transition">
          Entrega
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">Revisión Final</span>
      </nav>

      {/* Encabezado */}
      <div className="space-y-1">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span>Paso 2 de 2: Revisión de Orden</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
          Confirma los Detalles de tu Pedido
        </h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Verifica tus productos, cantidades y método de entrega antes de iniciar el proceso de pago.
        </p>
      </div>

      {/* Mensajes de error */}
      {errorMessage && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-start gap-3">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-200 text-rose-800 font-bold mt-0.5">
            !
          </div>
          <div className="space-y-2">
            <p className="font-bold">{errorMessage}</p>
            {isConflictError && (
              <div className="pt-1">
                <Link
                  href="/cart/availability"
                  className="inline-flex items-center rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
                >
                  Volver a Comprobar Disponibilidad
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Columna Izquierda: Artículos y Entrega */}
        <div className="lg:col-span-2 space-y-6">
          {/* Tarjeta de Artículos */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Productos a Ordenar ({cart.items.length})
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                Precios congelados por checkout
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {cart.items.map((item) => (
                <div key={item.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900 text-sm">{item.productName}</p>
                    <p className="text-xs text-slate-500">
                      SKU: <span className="font-mono text-slate-700">{item.skuCode}</span> • Cantidad: <span className="font-bold text-slate-900">{item.quantity}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-bold text-slate-900 text-sm">{item.subtotal.formatted}</span>
                    <span className="text-[11px] text-slate-400 block">{item.unitPrice.formatted} c/u</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tarjeta de Información de Entrega */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Información de Entrega
              </span>
              <Link
                href="/checkout"
                className="text-xs font-semibold text-slate-900 hover:underline"
              >
                Editar
              </Link>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 block">Método de Entrega</span>
                <span className="font-bold text-slate-900">
                  {delivery.method === 'HOME_DELIVERY' ? 'Envío a Domicilio' : 'Recogida en Tienda'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block">Receptor / Contacto</span>
                <p className="font-medium text-slate-800">
                  {delivery.recipientName} • Tel: {delivery.phone}
                </p>
              </div>

              {delivery.method === 'HOME_DELIVERY' ? (
                <div>
                  <span className="text-slate-400 block">Dirección de Destino</span>
                  <p className="font-medium text-slate-800">{delivery.addressLine}</p>
                  <p className="text-slate-500">{delivery.city}, {delivery.department}</p>
                </div>
              ) : (
                <div>
                  <span className="text-slate-400 block">Sucursal de Recogida</span>
                  <p className="font-medium text-slate-800">
                    {delivery.storeLocationId} - Sucursal MegaStore
                  </p>
                </div>
              )}

              {delivery.notes && (
                <div>
                  <span className="text-slate-400 block">Instrucciones Adicionales</span>
                  <p className="italic text-slate-600">{delivery.notes}</p>
                </div>
              )}
            </div>
          </div>

          {/* Tarjeta de Selección de Modalidad de Pago (PayKlik vs Crédito 30 días) */}
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
            <PaymentModeSelector
              selectedMode={paymentMode}
              onSelectMode={setPaymentMode}
              disabled={isSubmitting}
            />
          </div>
        </div>

        {/* Columna Derecha: Resumen de Totales y Acción */}
        <div className="space-y-4">
          <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm space-y-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-3">
              Resumen Económico
            </h2>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal de artículos</span>
                <span className="font-medium text-slate-900">{cart.subtotal.formatted}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Costo de envío / logística</span>
                <span className="font-semibold text-emerald-600">Gratis</span>
              </div>
              <div className="border-t border-slate-100 pt-3 flex justify-between items-baseline">
                <span className="text-sm font-bold text-slate-900">Total a Pagar</span>
                <span className="text-2xl font-black text-slate-900">{cart.total.formatted}</span>
              </div>
            </div>

            {/* Modalidad elegida en el resumen */}
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5 space-y-1 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Modalidad:</span>
                <span className="font-bold text-slate-900">
                  {paymentMode === 'CREDIT_30_DAYS'
                    ? 'Crédito a 30 días'
                    : 'Tarjeta (PayKlik)'}
                </span>
              </div>
              {paymentMode === 'CREDIT_30_DAYS' ? (
                <p className="text-[11px] text-violet-700 font-medium leading-relaxed">
                  Compra ahora, paga dentro de 30 días calendario.
                </p>
              ) : (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Cobro inmediato a través de pasarela de pago.
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 text-[11px] text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">Garantía de Idempotencia</p>
              <p>Tu orden cuenta con un identificador único seguro para evitar cobros dobles si tu conexión se interrumpe.</p>
            </div>

            <button
              type="button"
              onClick={handleConfirmCheckout}
              disabled={isSubmitting}
              className={`w-full rounded-xl py-3 px-4 text-xs font-bold uppercase tracking-wider text-white transition shadow-sm ${
                isSubmitting
                  ? 'bg-slate-400 cursor-not-allowed'
                  : paymentMode === 'CREDIT_30_DAYS'
                    ? 'bg-violet-800 hover:bg-violet-900'
                    : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Procesando orden...
                </span>
              ) : paymentMode === 'CREDIT_30_DAYS' ? (
                'Solicitar Crédito y Confirmar Pedido'
              ) : (
                'Confirmar y Proceder al Pago'
              )}
            </button>

            <div className="text-center">
              <Link
                href="/checkout"
                className="text-xs text-slate-500 hover:text-slate-900 transition"
              >
                Volver a Modificar Entrega
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
