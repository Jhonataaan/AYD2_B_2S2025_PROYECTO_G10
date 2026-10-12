'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { CartItem } from '../../lib/cart-context';
import { ProductIcon } from '../../ui/product-icon';

interface CartItemRowProps {
  item: CartItem;
  onUpdateQuantity: (skuIdOrCode: string, quantity: number) => Promise<boolean>;
  onRemoveItem: (skuIdOrCode: string) => Promise<boolean>;
  isUpdating: boolean;
}

export function CartItemRow({
  item,
  onUpdateQuantity,
  onRemoveItem,
  isUpdating,
}: CartItemRowProps) {
  const [isRowBusy, setIsRowBusy] = useState(false);
  const [typedQty, setTypedQty] = useState<string | null>(null);

  const handleDecrease = async () => {
    if (item.quantity <= 1) {
      handleRemove();
      return;
    }
    setIsRowBusy(true);
    await onUpdateQuantity(item.skuCode || item.skuId, item.quantity - 1);
    setIsRowBusy(false);
  };

  const handleIncrease = async () => {
    setIsRowBusy(true);
    await onUpdateQuantity(item.skuCode || item.skuId, item.quantity + 1);
    setIsRowBusy(false);
  };

  const handleRemove = async () => {
    setIsRowBusy(true);
    await onRemoveItem(item.skuCode || item.skuId);
    setIsRowBusy(false);
  };

  const formatAttributes = (attrs: Record<string, string>) => {
    const entries = Object.entries(attrs).filter(([k]) => k !== 'hex');
    if (entries.length === 0) return null;
    return entries.map(([_, v]) => v).join(' · ');
  };

  return (
    <div className={`relative flex flex-col sm:flex-row sm:items-center justify-between gap-5 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm transition ${isRowBusy || isUpdating ? 'opacity-60 pointer-events-none' : ''}`}>
      <div className="flex items-center gap-5">
        {/* Product Visual */}
        <Link
          href={`/products/${item.productSlug}`}
          className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-100 transition hover:scale-105"
        >
          <ProductIcon icon={item.imageUrl || item.productSlug} className="h-full w-full object-cover rounded-2xl" />
        </Link>

        {/* Product Meta */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
              {item.skuCode}
            </span>
            {item.brand && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {item.brand}
              </span>
            )}
          </div>

          <Link
            href={`/products/${item.productSlug}`}
            className="text-base font-bold text-slate-900 hover:text-slate-700 transition line-clamp-1"
          >
            {item.productName}
          </Link>

          {item.attributes && (
            <p className="text-xs text-slate-500 font-medium">
              {formatAttributes(item.attributes) || 'Estándar'}
            </p>
          )}

          <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium pt-0.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>Disponible · Centro de distribución</span>
          </div>
        </div>
      </div>

      {/* Pricing, Quantity & Delete */}
      <div className="flex items-center justify-between sm:justify-end gap-6 sm:gap-8 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
        {/* Unit Price */}
        <div className="text-left sm:text-right">
          <div className="text-base font-extrabold text-slate-900">
            {item.subtotal.formatted}
          </div>
          {item.quantity > 1 && (
            <div className="text-[11px] text-slate-400">
              {item.unitPrice.formatted} c/u
            </div>
          )}
        </div>

        {/* Quantity Controls */}
        <div className="flex h-10 items-center rounded-xl border border-slate-200 bg-white px-1 shadow-sm">
          <button
            type="button"
            disabled={isRowBusy || isUpdating}
            onClick={handleDecrease}
            aria-label="Disminuir cantidad"
            className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-30 transition"
          >
            -
          </button>
          <input
            type="number"
            min={1}
            max={999}
            disabled={isRowBusy || isUpdating}
            value={typedQty !== null ? typedQty : item.quantity}
            onChange={(e) => setTypedQty(e.target.value)}
            onBlur={async () => {
              if (typedQty === null) return;
              const parsed = parseInt(typedQty, 10);
              setTypedQty(null);
              if (!isNaN(parsed) && parsed >= 1 && parsed !== item.quantity) {
                setIsRowBusy(true);
                await onUpdateQuantity(item.skuCode || item.skuId, Math.min(999, parsed));
                setIsRowBusy(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            aria-label="Cantidad en el carrito"
            className="w-10 text-center text-xs font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-violet-500 rounded py-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button
            type="button"
            disabled={isRowBusy || isUpdating}
            onClick={handleIncrease}
            aria-label="Aumentar cantidad"
            className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-30 transition"
          >
            +
          </button>
        </div>

        {/* Delete Item Button */}
        <button
          type="button"
          disabled={isRowBusy || isUpdating}
          onClick={handleRemove}
          title="Eliminar producto del carrito"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </div>
  );
}
