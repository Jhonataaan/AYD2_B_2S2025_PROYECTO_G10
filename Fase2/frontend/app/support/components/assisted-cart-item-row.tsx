'use client';

import React from 'react';
import { ProductIcon } from '../../ui/product-icon';

interface CartItem {
  id: string;
  skuId: string;
  skuCode: string;
  productName: string;
  productSlug: string;
  brand?: string;
  imageUrl?: string;
  unitPrice: {
    amount: number;
    currency: string;
    formatted: string;
  };
  quantity: number;
  subtotal: {
    amount: number;
    currency: string;
    formatted: string;
  };
}

interface AssistedCartItemRowProps {
  item: CartItem;
  isUpdating: boolean;
  onUpdateQuantity: (skuCode: string, quantity: number) => void;
  onRemoveItem: (skuCode: string) => void;
}

export function AssistedCartItemRow({
  item,
  isUpdating,
  onUpdateQuantity,
  onRemoveItem,
}: AssistedCartItemRowProps) {
  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm hover:border-slate-300 transition">
      <div className="flex items-center gap-4 w-full sm:w-auto">
        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-100 border border-slate-100">
          <ProductIcon icon={item.imageUrl || item.productSlug} className="h-full w-full object-cover rounded-2xl" />
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {item.brand && (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                {item.brand}
              </span>
            )}
            <span className="text-[10px] font-mono font-semibold text-slate-400">
              SKU {item.skuCode}
            </span>
          </div>

          <h4 className="text-sm font-bold text-slate-900">{item.productName}</h4>

          <div className="text-xs text-slate-500">
            Precio unitario: <span className="font-semibold text-slate-700">{item.unitPrice.formatted}</span>
          </div>
        </div>
      </div>

      {/* Quantity & Subtotal */}
      <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
        <div className="text-right">
          <div className="text-base font-black text-slate-900">{item.subtotal.formatted}</div>
          <div className="text-[10px] text-slate-400">Subtotal</div>
        </div>

        {/* Quantity Selector */}
        <div className="flex h-10 items-center rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onUpdateQuantity(item.skuCode, Math.max(0, item.quantity - 1))}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 font-bold disabled:opacity-40 transition"
          >
            -
          </button>
          <span className="w-7 text-center text-xs font-bold text-slate-900">{item.quantity}</span>
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onUpdateQuantity(item.skuCode, item.quantity + 1)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 font-bold disabled:opacity-40 transition"
          >
            +
          </button>
        </div>

        {/* Delete item */}
        <button
          type="button"
          disabled={isUpdating}
          onClick={() => onRemoveItem(item.skuCode)}
          title="Eliminar producto"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition disabled:opacity-40"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </div>
  );
}
