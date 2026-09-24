'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '../lib/cart-context';
import { useSession } from '../features/auth';
import type { DeliveryDetails, DeliveryMethod } from './types';
import { STORE_LOCATION_IDS } from '../features/inventory';

export default function CheckoutDeliveryPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading: authLoading } = useSession();
  const { cart, isLoading: isCartLoading } = useCart();

  const [method, setMethod] = useState<DeliveryMethod>('HOME_DELIVERY');
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('Guatemala');
  const [department, setDepartment] = useState('Guatemala');
  const [storeLocationId, setStoreLocationId] = useState('STORE-01');
  const [notes, setNotes] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login?redirect=/checkout');
    }
  }, [authLoading, isAuthenticated, router]);

  // Precargar datos si el usuario ya tenía sesión o datos previos en sessionStorage
  useEffect(() => {
    queueMicrotask(() => {
      if (user?.fullName && !recipientName) {
        setRecipientName(user.fullName);
      }

      if (typeof window !== 'undefined') {
        const saved = sessionStorage.getItem('checkout_delivery_details');
        if (saved) {
          try {
            const parsed: DeliveryDetails = JSON.parse(saved);
            if (parsed.method) setMethod(parsed.method);
            if (parsed.recipientName) setRecipientName(parsed.recipientName);
            if (parsed.phone) setPhone(parsed.phone);
            if (parsed.addressLine) setAddressLine(parsed.addressLine);
            if (parsed.city) setCity(parsed.city);
            if (parsed.department) setDepartment(parsed.department);
            if (parsed.storeLocationId) setStoreLocationId(parsed.storeLocationId);
            if (parsed.notes) setNotes(parsed.notes);
          } catch {
            // Si falla parseo, ignorar
          }
        }
      }
    });
  }, [user, recipientName]);

  if (authLoading || isCartLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-96 rounded-3xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl space-y-8 pb-16 pt-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Carrito vacío</h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            No tienes productos en el carrito para procesar el checkout.
          </p>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
          >
            Ir a Productos
          </Link>
        </div>
      </div>
    );
  }

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!recipientName.trim()) {
      setErrorMessage('Por favor ingresa el nombre de la persona que recibe o recoge el pedido.');
      return;
    }

    if (!phone.trim()) {
      setErrorMessage('Por favor ingresa un número de teléfono de contacto.');
      return;
    }

    if (method === 'HOME_DELIVERY') {
      if (!addressLine.trim()) {
        setErrorMessage('Por favor especifica la dirección completa de entrega.');
        return;
      }
      if (!city.trim() || !department.trim()) {
        setErrorMessage('Por favor especifica municipio y departamento de entrega.');
        return;
      }
    }

    if (method === 'STORE_PICKUP') {
      if (!storeLocationId) {
        setErrorMessage('Por favor selecciona la tienda física donde recogerás el pedido.');
        return;
      }
    }

    const deliveryDetails: DeliveryDetails = {
      method,
      recipientName: recipientName.trim(),
      phone: phone.trim(),
      notes: notes.trim() || undefined,
      ...(method === 'HOME_DELIVERY'
        ? {
            addressLine: addressLine.trim(),
            city: city.trim(),
            department: department.trim(),
          }
        : {
            storeLocationId,
          }),
    };

    sessionStorage.setItem('checkout_delivery_details', JSON.stringify(deliveryDetails));
    router.push('/checkout/review');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 pb-16 pt-2">
      {/* Navegación y pasos */}
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/cart" className="hover:text-slate-900 transition">
          Carrito
        </Link>
        <span>/</span>
        <Link href="/cart/reservation" className="hover:text-slate-900 transition">
          Reserva
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">Método de Entrega</span>
      </nav>

      {/* Encabezado */}
      <div className="space-y-1">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
          <span className="h-2 w-2 rounded-full bg-slate-900" />
          <span>Paso 1 de 2: Entrega</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
          Selecciona tu Método de Entrega
        </h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Elige si deseas recibir tu pedido en tu domicilio o recogerlo en una de nuestras 32 tiendas físicas autorizadas.
        </p>
      </div>

      {errorMessage && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-start gap-3">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-200 text-rose-800 font-bold mt-0.5">
            !
          </div>
          <div>{errorMessage}</div>
        </div>
      )}

      <form onSubmit={handleContinue} className="space-y-6">
        {/* Selector de método de entrega */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setMethod('HOME_DELIVERY')}
            className={`rounded-2xl border p-5 text-left transition relative ${
              method === 'HOME_DELIVERY'
                ? 'border-slate-900 bg-slate-50/70 ring-2 ring-slate-900'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold text-slate-900">Envío a Domicilio</span>
              <div
                className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                  method === 'HOME_DELIVERY'
                    ? 'border-slate-900 bg-slate-900'
                    : 'border-slate-300'
                }`}
              >
                {method === 'HOME_DELIVERY' && (
                  <div className="h-1.5 w-1.5 rounded-full bg-white" />
                )}
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Recibe tus productos en la comodidad de tu casa u oficina con cobertura a nivel nacional.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMethod('STORE_PICKUP')}
            className={`rounded-2xl border p-5 text-left transition relative ${
              method === 'STORE_PICKUP'
                ? 'border-slate-900 bg-slate-50/70 ring-2 ring-slate-900'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold text-slate-900">Recogida en Tienda</span>
              <div
                className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                  method === 'STORE_PICKUP'
                    ? 'border-slate-900 bg-slate-900'
                    : 'border-slate-300'
                }`}
              >
                {method === 'STORE_PICKUP' && (
                  <div className="h-1.5 w-1.5 rounded-full bg-white" />
                )}
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Recoge sin costo adicional en cualquiera de nuestras 32 sucursales en todo el país.
            </p>
          </button>
        </div>

        {/* Formulario según el método */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
              {method === 'HOME_DELIVERY' ? 'Dirección de Entrega' : 'Sucursal de Recogida'}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="recipientName" className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre de quien recibe / recoge *
              </label>
              <input
                id="recipientName"
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Ej. Juan Pérez"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Teléfono de contacto *
              </label>
              <input
                id="phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ej. +502 5555-1234"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          {method === 'HOME_DELIVERY' ? (
            <div className="space-y-4">
              <div>
                <label htmlFor="addressLine" className="block text-xs font-semibold text-slate-700 mb-1">
                  Dirección completa *
                </label>
                <input
                  id="addressLine"
                  type="text"
                  required
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="Ej. 5ta Avenida 12-30 Zona 10, Edificio Los Robles Depto 402"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="city" className="block text-xs font-semibold text-slate-700 mb-1">
                    Municipio / Ciudad *
                  </label>
                  <input
                    id="city"
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ej. Ciudad de Guatemala"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="department" className="block text-xs font-semibold text-slate-700 mb-1">
                    Departamento *
                  </label>
                  <input
                    id="department"
                    type="text"
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Ej. Guatemala"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="storeLocationId" className="block text-xs font-semibold text-slate-700 mb-1">
                Tienda física para recogida *
              </label>
              <select
                id="storeLocationId"
                value={storeLocationId}
                onChange={(e) => setStoreLocationId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-900 bg-white focus:border-slate-900 focus:outline-none"
              >
                {STORE_LOCATION_IDS.map((storeId) => {
                  const storeNum = storeId.replace('STORE-', '');
                  return (
                    <option key={storeId} value={storeId}>
                      {storeId} - MegaStore Sucursal {storeNum}
                    </option>
                  );
                })}
              </select>
              <p className="mt-1.5 text-[11px] text-slate-400">
                Horario de atención para recogida: Lunes a Domingo de 09:00 a 20:00 hrs.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Instrucciones adicionales o referencias (opcional)
            </label>
            <textarea
              id="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Portón color blanco, dejar en garita si no responde el timbre"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        {/* Botones de acción */}
        <div className="flex items-center justify-between pt-2">
          <Link
            href="/cart/reservation"
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
          >
            Volver a Reserva
          </Link>

          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
          >
            Continuar a Revisión
          </button>
        </div>
      </form>
    </div>
  );
}
