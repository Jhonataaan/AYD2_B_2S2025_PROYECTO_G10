'use client';

import React from 'react';

interface ProductQuantityControlProps {
  quantity: number;
  onDecrease: () => void;
  onIncrease: () => void;
  onChangeQuantity?: (quantity: number) => void;
}

export function ProductQuantityControl({
  quantity,
  onDecrease,
  onIncrease,
  onChangeQuantity,
}: ProductQuantityControlProps) {
  return (
    <div className="flex h-12 items-center rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
      <button
        type="button"
        disabled={quantity <= 1}
        onClick={onDecrease}
        aria-label="Disminuir cantidad"
        className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-30 transition"
      >
        -
      </button>
      <input
        type="number"
        min={1}
        max={999}
        value={quantity}
        onChange={(e) => {
          const val = parseInt(e.target.value, 10);
          if (!isNaN(val) && val >= 1) {
            onChangeQuantity?.(Math.min(999, val));
          } else if (e.target.value === '') {
            onChangeQuantity?.(1);
          }
        }}
        aria-label="Cantidad de producto"
        className="w-12 text-center text-xs font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-violet-500 rounded py-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={onIncrease}
        aria-label="Aumentar cantidad"
        className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg transition"
      >
        +
      </button>
    </div>
  );
}
