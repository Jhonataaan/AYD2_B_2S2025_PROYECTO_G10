'use client';

import { CartConflictModal } from '../../../cart/components/cart-conflict-modal';
import { CartEmptyState } from '../../../cart/components/cart-empty-state';
import { CartItemRow } from '../../../cart/components/cart-item-row';
import { CartSkeleton } from '../../../cart/components/cart-skeleton';
import { CartSummary } from '../../../cart/components/cart-summary';
import { useCart } from '../context/cart-context';

export function CartPageScreen() {
  const {
    cart,
    isLoading,
    isUpdating,
    conflictError,
    error,
    updateQuantity,
    removeItem,
    clearCart,
    refreshCart,
    dismissConflict,
  } = useCart();

  if (isLoading && !cart) return <CartSkeleton />;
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
  if (!cart || cart.items.length === 0) return <CartEmptyState />;

  return (
    <div className="space-y-8 pb-16">
      {conflictError && (
        <CartConflictModal
          message={conflictError}
          onRefresh={() => {
            void refreshCart();
            dismissConflict();
          }}
          onDismiss={dismissConflict}
        />
      )}
      <div className="pt-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          Tu carrito
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {cart.totalItems}{' '}
          {cart.totalItems === 1
            ? 'producto sincronizado'
            : 'productos sincronizados'}{' '}
          desde web y tienda.
        </p>
      </div>
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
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
        </div>
        <div className="lg:sticky lg:top-24 lg:col-span-4">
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
