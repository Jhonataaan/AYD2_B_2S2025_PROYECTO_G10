'use client';

import React from 'react';
import { ProductQuantityControl } from './product-quantity-control';

interface ProductAddCartActionProps {
  quantity: number;
  isAddingToCart: boolean;
  cartSuccessMessage: string | null;
  cartErrorMessage: string | null;
  onDecreaseQuantity: () => void;
  onIncreaseQuantity: () => void;
  onChangeQuantity?: (quantity: number) => void;
  onAddToCart: () => void;
}

export function ProductAddCartAction({
  quantity,
  isAddingToCart,
  cartSuccessMessage,
  cartErrorMessage,
  onDecreaseQuantity,
  onIncreaseQuantity,
  onChangeQuantity,
  onAddToCart,
}: ProductAddCartActionProps) {
  return (
    <div className="space-y-3">
      {/* Success Toast */}
      {cartSuccessMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 animate-fade-in flex items-center gap-2">
          <svg className="h-4 w-4 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span>{cartSuccessMessage}</span>
        </div>
      )}

      {/* Error Toast */}
      {cartErrorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 animate-fade-in flex items-center gap-2">
          <svg className="h-4 w-4 text-rose-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
          <span>{cartErrorMessage}</span>
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-3 pt-2">
        <ProductQuantityControl
          quantity={quantity}
          onDecrease={onDecreaseQuantity}
          onIncrease={onIncreaseQuantity}
          onChangeQuantity={onChangeQuantity}
        />

        <button
          type="button"
          disabled={isAddingToCart}
          onClick={onAddToCart}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#475569] px-6 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#334155] active:scale-[0.99] disabled:opacity-60"
        >
          {isAddingToCart ? (
            <>
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              <span>Agregando...</span>
            </>
          ) : (
            <>
              <span>Agregar al carrito</span>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
