'use client';

import { useState } from 'react';
import type { CreatePaymentInput, PaymentMethod } from '../model/payment.types';
import { TEST_CARDS } from '../lib/payment-view';

interface MethodOption {
  method: PaymentMethod;
  title: string;
  description: string;
  available: boolean;
}

const METHODS: MethodOption[] = [
  {
    method: 'CARD',
    title: 'Tarjeta tokenizada',
    description: 'Cobro inmediato a través de PayKlik (pasarela ficticia).',
    available: true,
  },
  {
    method: 'BANK_TRANSFER',
    title: 'Transferencia bancaria',
    description: 'No disponible en esta versión.',
    available: false,
  },
  {
    method: 'DIGITAL_WALLET',
    title: 'Billetera digital',
    description: 'No disponible en esta versión.',
    available: false,
  },
];

interface PaymentMethodFormProps {
  totalLabel: string;
  isSubmitting: boolean;
  onSubmit: (input: CreatePaymentInput) => void;
}

export function PaymentMethodForm({
  totalLabel,
  isSubmitting,
  onSubmit,
}: PaymentMethodFormProps) {
  const [cardAlias, setCardAlias] = useState<string>(TEST_CARDS[0].alias);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    onSubmit({ method: 'CARD', paymentToken: cardAlias });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <fieldset className="space-y-3" disabled={isSubmitting}>
        <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Medio de pago
        </legend>
        {METHODS.map((option) => {
          const selected = option.method === 'CARD' && option.available;
          return (
            <label
              key={option.method}
              className={`flex items-start gap-3 rounded-2xl border p-4 transition ${
                !option.available
                  ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60'
                  : selected
                    ? 'cursor-pointer border-slate-900 bg-slate-50'
                    : 'cursor-pointer border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="payment-method"
                value={option.method}
                checked={selected}
                disabled={!option.available}
                readOnly
                className="mt-1 h-4 w-4 accent-slate-900"
              />
              <span>
                <span className="block text-sm font-bold text-slate-900">
                  {option.title}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {option.description}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="space-y-2">
        <label
          htmlFor="card-alias"
          className="block text-xs font-semibold text-slate-600"
        >
          Tarjeta de prueba
        </label>
        <select
          id="card-alias"
          value={cardAlias}
          disabled={isSubmitting}
          onChange={(event) => setCardAlias(event.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800"
        >
          {TEST_CARDS.map((card) => (
            <option key={card.alias} value={card.alias}>
              {card.label}
            </option>
          ))}
        </select>
        <p className="text-[11px] leading-relaxed text-slate-500">
          Por seguridad y cumplimiento (RES-10) esta pantalla nunca solicita ni
          envía números de tarjeta ni códigos CVV: solo se usa un alias de prueba.
        </p>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        className="w-full rounded-xl bg-slate-900 px-6 py-3 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? 'Procesando pago…' : `Pagar ${totalLabel}`}
      </button>
    </form>
  );
}
