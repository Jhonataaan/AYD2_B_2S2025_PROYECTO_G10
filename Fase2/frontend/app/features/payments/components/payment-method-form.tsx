'use client';

import { useState } from 'react';
import type { CreatePaymentInput, PaymentMethod } from '../model/payment.types';
import { TEST_CARDS } from '../lib/payment-view';

interface MethodOption {
  method: PaymentMethod;
  title: string;
  description: string;
}

const METHODS: MethodOption[] = [
  {
    method: 'CARD',
    title: 'Tarjeta tokenizada',
    description: 'Cobro inmediato a través de PayKlik (pasarela ficticia).',
  },
  {
    method: 'BANK_TRANSFER',
    title: 'Transferencia bancaria',
    description: 'Se registra y queda pendiente de conciliación por Finanzas.',
  },
  {
    method: 'DIGITAL_WALLET',
    title: 'Billetera digital',
    description: 'Se registra y queda pendiente de conciliación por Finanzas.',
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
  const [method, setMethod] = useState<PaymentMethod>('CARD');
  const [cardAlias, setCardAlias] = useState<string>(TEST_CARDS[0].alias);
  const [reference, setReference] = useState('');

  const referenceValid =
    reference.trim() === '' || /^[A-Za-z0-9 ._-]{3,60}$/.test(reference.trim());

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !referenceValid) return;

    onSubmit(
      method === 'CARD'
        ? { method, paymentToken: cardAlias }
        : {
            method,
            ...(reference.trim() ? { reference: reference.trim() } : {}),
          },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <fieldset className="space-y-3" disabled={isSubmitting}>
        <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Medio de pago
        </legend>
        {METHODS.map((option) => {
          const selected = option.method === method;
          return (
            <label
              key={option.method}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                selected
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="payment-method"
                value={option.method}
                checked={selected}
                onChange={() => setMethod(option.method)}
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

      {method === 'CARD' ? (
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
      ) : (
        <div className="space-y-2">
          <label
            htmlFor="payment-reference"
            className="block text-xs font-semibold text-slate-600"
          >
            Referencia del comprobante (opcional)
          </label>
          <input
            id="payment-reference"
            type="text"
            value={reference}
            maxLength={60}
            disabled={isSubmitting}
            onChange={(event) => setReference(event.target.value)}
            aria-invalid={!referenceValid}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800"
          />
          {!referenceValid && (
            <p className="text-[11px] font-semibold text-rose-600">
              Usa de 3 a 60 caracteres: letras, números, espacios, punto, guion o
              guion bajo.
            </p>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting || !referenceValid}
        aria-busy={isSubmitting}
        className="w-full rounded-xl bg-slate-900 px-6 py-3 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? 'Procesando pago…' : `Pagar ${totalLabel}`}
      </button>
    </form>
  );
}
