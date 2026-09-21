import Link from 'next/link';
import type { PaymentView } from '../lib/payment-view';

interface PaymentResultPanelProps {
  view: Exclude<PaymentView, { kind: 'PAYABLE' }>;
  orderId: string;
  isRefreshing: boolean;
  onRefresh: () => void;
}

const ORDER_LINK_CLASS =
  'w-full rounded-xl bg-slate-900 px-6 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800 sm:w-auto';
const SECONDARY_BUTTON_CLASS =
  'w-full rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-center text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto';

export function PaymentResultPanel({
  view,
  orderId,
  isRefreshing,
  onRefresh,
}: PaymentResultPanelProps) {
  if (view.kind === 'APPROVED') {
    return (
      <Panel
        tone="emerald"
        title="Pago aprobado"
        description="Recibimos tu pago. Tu pedido ya se encuentra pagado y continúa con la emisión de su factura."
        detail={view.payment?.reference ? `Referencia: ${view.payment.reference}` : undefined}
      >
        <Link href={`/orders/${orderId}`} className={ORDER_LINK_CLASS}>
          Ver seguimiento de la orden
        </Link>
      </Panel>
    );
  }

  if (view.kind === 'PROCESSING') {
    return (
      <Panel
        tone="blue"
        title="Procesando tu pago…"
        description="Estamos confirmando el cobro con la pasarela. Esta pantalla se actualiza sola."
        busy
      />
    );
  }

  if (view.kind === 'VERIFYING') {
    return (
      <Panel
        tone="orange"
        title="Pago en verificación"
        description="No pudimos confirmar el resultado del cobro. No vuelvas a pagar: si el cobro se realizó, se reflejará en tu orden y no se cobrará dos veces."
        detail="Mientras tanto no se permiten nuevos intentos de pago para esta orden."
      >
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className={SECONDARY_BUTTON_CLASS}
        >
          {isRefreshing ? 'Actualizando…' : 'Actualizar estado'}
        </button>
        <Link href={`/orders/${orderId}`} className={ORDER_LINK_CLASS}>
          Ver seguimiento de la orden
        </Link>
      </Panel>
    );
  }

  if (view.kind === 'RECONCILING') {
    return (
      <Panel
        tone="amber"
        title="Pago pendiente de conciliación"
        description="Registramos tu pago. Finanzas lo conciliará y, cuando se confirme, tu orden continuará su proceso."
        detail={view.payment.reference ? `Referencia: ${view.payment.reference}` : undefined}
      >
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className={SECONDARY_BUTTON_CLASS}
        >
          {isRefreshing ? 'Actualizando…' : 'Actualizar estado'}
        </button>
        <Link href={`/orders/${orderId}`} className={ORDER_LINK_CLASS}>
          Ver seguimiento de la orden
        </Link>
      </Panel>
    );
  }

  return (
    <Panel tone="slate" title="Esta orden no admite pagos" description={view.reason}>
      <Link href="/orders" className={ORDER_LINK_CLASS}>
        Volver a mis pedidos
      </Link>
    </Panel>
  );
}

const TONES = {
  emerald: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
  blue: 'border-blue-200 bg-blue-50/60 text-blue-900',
  orange: 'border-orange-200 bg-orange-50/70 text-orange-900',
  amber: 'border-amber-200 bg-amber-50/70 text-amber-900',
  slate: 'border-slate-200 bg-slate-50 text-slate-800',
} as const;

function Panel({
  tone,
  title,
  description,
  detail,
  busy = false,
  children,
}: {
  tone: keyof typeof TONES;
  title: string;
  description: string;
  detail?: string;
  busy?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`space-y-3 rounded-2xl border p-5 text-xs ${TONES[tone]}`}
    >
      <div className="flex items-center gap-2 text-sm font-bold">
        {busy && (
          <span className="h-2 w-2 animate-pulse rounded-full bg-current" />
        )}
        <span>{title}</span>
      </div>
      <p className="leading-relaxed opacity-90">{description}</p>
      {detail && <p className="font-mono text-[11px] opacity-80">{detail}</p>}
      {children && (
        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:justify-end">
          {children}
        </div>
      )}
    </div>
  );
}
