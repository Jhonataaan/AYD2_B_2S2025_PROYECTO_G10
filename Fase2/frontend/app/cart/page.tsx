'use client';

import React from 'react';
import { useCart } from '../lib/cart-context';
import { CartConflictModal } from './components/cart-conflict-modal';
import { CartEmptyState } from './components/cart-empty-state';
import { CartItemRow } from './components/cart-item-row';
import { CartSkeleton } from './components/cart-skeleton';
import { CartSummary } from './components/cart-summary';

export default function CartPage() {
  const {
    cart,
    isLoading,
    isUpdating,
    conflictError,
    updateQuantity,
    removeItem,
    clearCart,
    refreshCart,
    dismissConflict,
    error,
  } = useCart();

  if (isLoading && !cart) {
    return <CartSkeleton />;
  }

  if (error && !cart) {
    return (
      <div className="space-y-4 py-12 text-center">
        <p className="text-sm text-rose-700">{error}</p>
        <button
          type="button"
          onClick={() => void refreshCart()}
          className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return <CartEmptyState />;
  }

  return (
    <div className="space-y-8 pb-16">
      {/* Concurrency Conflict Modal */}
      {conflictError && (
        <CartConflictModal
          message={conflictError}
          onRefresh={() => {
            refreshCart();
            dismissConflict();
          }}
          onDismiss={dismissConflict}
        />
      )}

      {/* Header Section matching Mockup 02 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            Tu carrito
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {cart.totalItems} {cart.totalItems === 1 ? 'producto sincronizado' : 'productos sincronizados'} desde web y tienda.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 border border-emerald-200">
          <svg className="h-3.5 w-3.5 text-emerald-600 animate-spin-slow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          <span>Sincronizado ahora</span>
        </div>
      </div>

      {/* Main Grid: Item Rows & Summary Card */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left Column: Cart Items List */}
        <div className="space-y-4 lg:col-span-8">
          {cart.items.map((item) => (
            <CartItemRow
              key={item.id}
              item={item}
              onUpdateQuantity={updateQuantity}
              onRemoveItem={removeItem}
              isUpdating={isUpdating}
            />
          ))}

          {/* Info Banner matching Mockup 02 */}
          <div className="flex items-center gap-2.5 rounded-2xl bg-slate-100/80 px-5 py-3.5 text-xs text-slate-600">
            <svg className="h-4 w-4 text-slate-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>La disponibilidad se confirma al reservar el inventario en el siguiente paso.</span>
          </div>
        </div>

        {/* Right Column: Order Summary Card */}
        <div className="lg:col-span-4 sticky top-24">
          <CartSummary
            cart={cart}
            onClearCart={clearCart}
            isUpdating={isUpdating}
          />
        </div>
      </div>
    </div>
  );
}
