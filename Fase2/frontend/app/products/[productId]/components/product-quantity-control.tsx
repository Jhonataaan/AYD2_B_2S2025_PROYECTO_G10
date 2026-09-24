'use client';

import React from 'react';

interface ProductQuantityControlProps {
  quantity: number;
  onDecrease: () => void;
  onIncrease: () => void;
}

export function ProductQuantityControl({
  quantity,
  onDecrease,
  onIncrease,
}: ProductQuantityControlProps) {
  return (
    <div className="flex h-12 items-center rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
      <button
        type="button"
        disabled={quantity <= 1}
        onClick={onDecrease}
        aria-label="Disminuir cantidad"
        className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-30"
      >
        -
      </button>
      <span className="w-8 text-center text-xs font-bold text-slate-900">
        {quantity}
      </span>
      <button
        type="button"
        onClick={onIncrease}
        aria-label="Aumentar cantidad"
        className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg"
      >
        +
      </button>
    </div>
  );
}
