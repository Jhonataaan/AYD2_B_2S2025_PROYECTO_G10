'use client';

import React from 'react';

interface SkuOption {
  id: string;
  code: string;
  name: string;
  price: {
    amount: number;
    formatted: string;
  };
}

interface ProductOption {
  id: string;
  name: string;
  brand?: string;
  skus: SkuOption[];
}

interface QuickAddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: ProductOption[];
  selectedSkuCode: string;
  setSelectedSkuCode: (code: string) => void;
  quantity: number;
  setQuantity: (updater: (q: number) => number) => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
  isAdding: boolean;
}

export function QuickAddProductModal({
  isOpen,
  onClose,
  products,
  selectedSkuCode,
  setSelectedSkuCode,
  quantity,
  setQuantity,
  onSubmit,
  isAdding,
}: QuickAddProductModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-5 border border-slate-100">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-slate-900">Agregar Producto al Carrito</h3>
            <p className="text-xs text-slate-500">Selecciona el producto y variante solicitado por el cliente.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Producto y Variante (SKU):
            </label>
            <select
              value={selectedSkuCode}
              onChange={(e) => setSelectedSkuCode(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 focus:border-slate-800 focus:bg-white focus:outline-none transition cursor-pointer"
            >
              {products.length === 0 ? (
                <option value="" disabled>
                  Cargando productos del catálogo...
                </option>
              ) : (
                products.map((p) => (
                  <optgroup key={p.id} label={`${p.brand ? p.brand + ' - ' : ''}${p.name}`}>
                    {p.skus.map((sku) => (
                      <option key={sku.id} value={sku.code}>
                        {p.name} - {sku.name || sku.code} ({sku.price.formatted})
                      </option>
                    ))}
                  </optgroup>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Cantidad a agregar:
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="h-10 w-10 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-30 transition"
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
                    setQuantity(() => Math.min(999, val));
                  } else if (e.target.value === '') {
                    setQuantity(() => 1);
                  }
                }}
                aria-label="Cantidad a agregar"
                className="h-10 w-16 text-center text-sm font-bold text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-slate-900 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                className="h-10 w-10 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 hover:bg-slate-50 transition"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isAdding}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm disabled:opacity-60"
            >
              {isAdding ? (
                <>
                  <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Agregando...</span>
                </>
              ) : (
                <span>Agregar al Carrito</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
