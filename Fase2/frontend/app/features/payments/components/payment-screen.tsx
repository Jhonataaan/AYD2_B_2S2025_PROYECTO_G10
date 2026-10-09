'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useSession } from '../../auth';
import { OrderStatusBadge } from '../../../orders/order-status-badge';
import { useCreatePayment } from '../hooks/use-create-payment';
import { useOrderPayments, usePayableOrder } from '../hooks/use-order-payments';
import { usePaymentOperationKey } from '../hooks/use-payment-operation-key';
import { derivePaymentView } from '../lib/payment-view';
import type { CreatePaymentInput } from '../model/payment.types';
import { CreditEvaluationPanel } from './credit-evaluation-panel';
import { PaymentMethodForm } from './payment-method-form';
import { PaymentResultPanel } from './payment-result-panel';
import { PaymentStatusBadge } from './payment-status-badge';

export function PaymentScreen({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, user } = useSession();
  const orderQuery = usePayableOrder(orderId, isAuthenticated);
  const paymentsQuery = useOrderPayments(orderId, isAuthenticated);
  const { submitPayment, isSubmitting, submitError, resetSubmitError } =
    useCreatePayment(orderId);
  const { currentKey, rotateKey } = usePaymentOperationKey(orderId);
  // Segunda barrera contra el doble clic, además de deshabilitar el botón.
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push(`/login?redirect=/orders/${orderId}/payment`);
    }
  }, [authLoading, isAuthenticated, router, orderId]);

  const { order } = orderQuery;
  const { payments } = paymentsQuery;

  async function handleSubmit(input: CreatePaymentInput) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    resetSubmitError();

    try {
      const payment = await submitPayment({
        input,
        idempotencyKey: currentKey(JSON.stringify(input)),
      });
      if (payment.status === 'APPROVED') {
        rotateKey();
        router.push(`/orders/${orderId}`);
      } else if (payment.status === 'REJECTED') {
        // El siguiente intento es otra operación, con otra llave.
        rotateKey();
      }
    } catch {
      // Se conserva la llave: reintentar la misma operación no puede cobrar dos veces.
      void paymentsQuery.refetchPayments();
    } finally {
      submittingRef.current = false;
    }
  }

  function refreshState() {
    void orderQuery.refetchOrder();
    void paymentsQuery.refetchPayments();
  }

  if (authLoading || orderQuery.isLoading || paymentsQuery.isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-12">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-64 animate-pulse rounded-3xl bg-slate-200" />
      </div>
    );
  }

  const loadError = orderQuery.error ?? paymentsQuery.error;
  if (loadError || !order) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">
            No se pudo cargar el pago de la orden
          </h1>
          <p className="text-sm text-slate-600">
            {loadError ?? 'La orden solicitada no existe o no tienes permisos para pagarla.'}
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={refreshState}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reintentar
            </button>
            <Link
              href="/orders"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Volver a mis pedidos
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isClient = Boolean(user?.roles.includes('CLIENT'));
  const view = derivePaymentView(order, payments);
  const latest = payments[0] ?? null;

  return (
    <div className="mx-auto max-w-2xl space-y-8 pb-16 pt-6">
      <div className="space-y-6 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Pago de la orden
          </span>
          <h1 className="mt-1 text-xl font-black text-slate-900">
            Confirma y paga tu pedido
          </h1>
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500">Número de pedido:</span>
            <span className="font-mono font-bold text-slate-900">{order.orderNumber}</span>
          </div>
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500">Estado de la orden:</span>
            <OrderStatusBadge status={order.status} size="sm" />
          </div>
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-slate-500">Estado del pago:</span>
            {latest ? (
              <PaymentStatusBadge status={latest.status} />
            ) : (
              <span className="font-medium text-slate-600">Sin pagos registrados</span>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Total a pagar:</span>
            <span className="text-base font-black text-slate-900">
              {order.totalFormatted ??
                `${order.total.currency} ${(order.total.amountMinor / 100).toFixed(2)}`}
            </span>
          </div>
        </div>

        {view.kind === 'CREDIT_EVALUATION' ? (
          <CreditEvaluationPanel
            orderId={orderId}
            onRefreshOrder={refreshState}
          />
        ) : view.kind === 'PAYABLE' ? (
          isClient ? (
            <div className="space-y-5">
              {view.lastRejected && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
                >
                  <p className="font-bold">Pago rechazado</p>
                  <p className="mt-1 leading-relaxed">
                    {view.lastRejected.failureMessage ??
                      'No fue posible procesar el pago. Intenta nuevamente.'}
                  </p>
                  <p className="mt-1 opacity-80">
                    Puedes intentarlo de nuevo sin crear otra orden.
                  </p>
                </div>
              )}
              {submitError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700"
                >
                  {submitError}
                </div>
              )}
              <PaymentMethodForm
                totalLabel={
                  order.totalFormatted ??
                  `${order.total.currency} ${(order.total.amountMinor / 100).toFixed(2)}`
                }
                isSubmitting={isSubmitting}
                onSubmit={(input) => void handleSubmit(input)}
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Solo el cliente dueño de la orden puede pagarla desde esta pantalla.
            </div>
          )
        ) : (
          <>
            {submitError && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700"
              >
                {submitError}
              </div>
            )}
            <PaymentResultPanel
              view={view}
              orderId={orderId}
              isRefreshing={paymentsQuery.isFetching}
              onRefresh={refreshState}
            />
          </>
        )}

        <p className="text-[11px] leading-relaxed text-slate-400">
          Entorno de demostración: PayKlik es un proveedor ficticio y no procesa
          dinero real. El monto siempre lo calcula el servidor a partir de la orden.
        </p>
      </div>
    </div>
  );
}
