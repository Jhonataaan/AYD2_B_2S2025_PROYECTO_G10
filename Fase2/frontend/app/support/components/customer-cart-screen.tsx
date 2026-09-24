'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { RoleGuard, useSession } from '../../features/auth';
import { AgentSupportHeader } from './agent-support-header';
import { AssistedCartItemRow } from './assisted-cart-item-row';
import { AssistedCartSummary } from './assisted-cart-summary';
import { QuickAddProductModal } from './quick-add-product-modal';
import { CloseSessionModal } from './close-session-modal';
import { ConfirmClearCartModal } from './confirm-clear-cart-modal';
import { supportRequest } from '../api/support-http';

interface CartItem {
  id: string;
  skuId: string;
  skuCode: string;
  productName: string;
  productSlug: string;
  brand?: string;
  attributes: Record<string, string>;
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

interface Cart {
  id: string;
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  version: number;
  items: CartItem[];
  subtotal: {
    amount: number;
    currency: string;
    formatted: string;
  };
  total: {
    amount: number;
    currency: string;
    formatted: string;
  };
  totalItems: number;
  updatedAt: string;
}

interface CustomerInfo {
  id: string;
  fullName: string;
  email: string;
  nit?: string;
  cui?: string;
  phone?: string;
}

interface ActiveSession {
  id: string;
  agentId: string;
  agentName: string;
  customerId: string;
  customerName: string;
  status: string;
  correlationId: string;
}

interface ProductOption {
  id: string;
  name: string;
  brand?: string;
  skus: Array<{
    id: string;
    code: string;
    name: string;
    price: {
      amount: number;
      formatted: string;
    };
  }>;
}

export function CustomerCartScreen() {
  const params = useParams();
  const router = useRouter();
  const customerId = params?.customerId as string;
  const { user, accessToken } = useSession();

  const [cart, setCart] = useState<Cart | null>(null);
  const [customer, setCustomer] = useState<CustomerInfo | null>(null);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Modals state
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Quick Add Product state
  const [catalogProducts, setCatalogProducts] = useState<ProductOption[]>([]);
  const [selectedSkuCode, setSelectedSkuCode] = useState<string>('');
  const [addQuantity, setAddQuantity] = useState<number>(1);
  const [isAddingProduct, setIsAddingProduct] = useState(false);

  // Load Data
  const loadData = useCallback(async () => {
    if (!customerId || !accessToken) return;
    setIsLoading(true);
    try {
      const [custRes, sessRes, cartRes] = await Promise.all([
        supportRequest<{ customer: CustomerInfo }>(`/api/support/customers/${customerId}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }),
        supportRequest<ActiveSession | null>('/api/support/sessions/active', {
          headers: { Authorization: `Bearer ${accessToken}` },
        }),
        supportRequest<Cart>('/api/support/sessions/active/cart', {
          headers: { Authorization: `Bearer ${accessToken}` },
        }),
      ]);

      if (custRes.ok) {
        const custData = await custRes.json();
        setCustomer(custData.customer);
      }

      if (sessRes.ok) {
        const sessData = await sessRes.json();
        setSession(sessData);
      }

      if (cartRes.ok) {
        const cartData = await cartRes.json();
        setCart(cartData);
        setConflictError(null);
      }
    } catch (err) {
      console.error('Error loading support cart:', err);
    } finally {
      setIsLoading(false);
    }
  }, [customerId, accessToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Load catalog for quick add modal
  useEffect(() => {
    async function loadCatalog() {
      if (!isAddModalOpen || !accessToken) return;
      try {
        const res = await supportRequest<{ data?: ProductOption[]; items?: ProductOption[] }>('/api/products?limit=50');
        if (res.ok) {
          const json = await res.json();
          const itemsList = json.data || json.items || [];
          const mappedProducts: ProductOption[] = itemsList.map((p: any) => ({
            id: p.id,
            name: p.name,
            brand: p.brand,
            skus:
              p.skus && p.skus.length > 0
                ? p.skus
                : p.primarySku
                  ? [
                      {
                        id: p.primarySku.id,
                        code: p.primarySku.code,
                        name: p.primarySku.name || p.name,
                        price: p.price || { amount: 0, formatted: 'Q 0.00' },
                      },
                    ]
                  : [],
          }));

          setCatalogProducts(mappedProducts);
          if (mappedProducts.length > 0 && mappedProducts[0].skus?.length > 0) {
            setSelectedSkuCode(mappedProducts[0].skus[0].code);
          }
        }
      } catch (err) {
        console.error('Error loading catalog products:', err);
      }
    }
    loadCatalog();
  }, [isAddModalOpen, accessToken]);

  // Cart Operations
  const handleUpdateQuantity = async (skuCode: string, newQuantity: number) => {
    if (!accessToken || !cart) return;
    setIsUpdating(true);
    try {
      const res = await supportRequest<Cart>(
        `/api/support/sessions/active/cart/items/${encodeURIComponent(skuCode)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            quantity: newQuantity,
            expectedVersion: cart.version,
          }),
        },
      );

      if (res.status === 409) {
        setConflictError(
          'El carrito fue modificado concurrentemente (CART_VERSION_CONFLICT). Se ha sincronizado la versión más reciente.',
        );
        await loadData();
        return;
      }

      if (res.ok) {
        const updated = await res.json();
        setCart(updated);
      }
    } catch (err) {
      console.error('Error updating item quantity:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRemoveItem = async (skuCode: string) => {
    if (!accessToken || !cart) return;
    setIsUpdating(true);
    try {
      const res = await supportRequest<Cart>(
        `/api/support/sessions/active/cart/items/${encodeURIComponent(skuCode)}?expectedVersion=${cart.version}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );

      if (res.status === 409) {
        setConflictError('Conflicto de versión al eliminar el producto.');
        await loadData();
        return;
      }

      if (res.ok) {
        const updated = await res.json();
        setCart(updated);
      }
    } catch (err) {
      console.error('Error removing item:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleClearCart = async () => {
    if (!accessToken || !cart) return;

    setIsUpdating(true);
    try {
      const res = await supportRequest<Cart>(
        `/api/support/sessions/active/cart?expectedVersion=${cart.version}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );

      if (res.ok) {
        const updated = await res.json();
        setCart(updated);
      }
    } catch (err) {
      console.error('Error clearing cart:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAddProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSkuCode || !accessToken || !cart) return;

    setIsAddingProduct(true);
    try {
      const res = await supportRequest<Cart>('/api/support/sessions/active/cart/items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          skuCode: selectedSkuCode,
          quantity: addQuantity,
          expectedVersion: cart.version,
        }),
      });

      if (res.status === 409) {
        setConflictError('El carrito fue actualizado desde otro canal.');
        await loadData();
        setIsAddModalOpen(false);
        return;
      }

      if (res.ok) {
        const updated = await res.json();
        setCart(updated);
        setIsAddModalOpen(false);
        setAddQuantity(1);
      }
    } catch (err) {
      console.error('Error adding product to cart:', err);
    } finally {
      setIsAddingProduct(false);
    }
  };

  const handleCloseSessionConfirm = async (notes: string) => {
    if (!accessToken) return;

    if (session) {
      try {
        await supportRequest(`/api/support/sessions/${session.id}/close`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ notes }),
        });
      } catch (err) {
        console.error('Error closing session:', err);
      }
    }

    router.push('/support/customers');
  };

  if (isLoading) {
    return (
      <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
        <div className="mx-auto max-w-6xl space-y-6 py-8">
          <div className="h-16 rounded-2xl bg-slate-200 animate-pulse" />
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="h-96 rounded-3xl bg-slate-200 lg:col-span-8 animate-pulse" />
            <div className="h-72 rounded-3xl bg-slate-200 lg:col-span-4 animate-pulse" />
          </div>
        </div>
      </RoleGuard>
    );
  }

  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <div className="mx-auto max-w-6xl space-y-6 pb-20 pt-2">
        {/* Modular Fixed Header: Agent & Customer Context */}
        <AgentSupportHeader
          agentName={user?.fullName || 'Call Center'}
          customerName={customer?.fullName || 'Cliente'}
          customerNit={customer?.nit}
          onCloseClick={() => setIsCloseModalOpen(true)}
        />

        {/* Title & Actions Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
              Carrito Asistido
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Modifica productos en nombre del cliente. Los cambios se sincronizan en tiempo real con su cuenta.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm active:scale-[0.99]"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span>Agregar Producto</span>
            </button>

            {cart && cart.items.length > 0 && (
              <button
                type="button"
                onClick={() => setIsClearModalOpen(true)}
                disabled={isUpdating}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition disabled:opacity-50"
              >
                Vaciar Carrito
              </button>
            )}
          </div>
        </div>

        {/* Concurrency Conflict Banner */}
        {conflictError && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-900 shadow-sm flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <svg className="h-5 w-5 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span>{conflictError}</span>
            </div>
            <button
              type="button"
              onClick={() => setConflictError(null)}
              className="rounded-lg bg-amber-200/80 px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-300"
            >
              Entendido
            </button>
          </div>
        )}

        {/* Cart Content Layout */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Column: Cart Items List */}
          <div className="space-y-4 lg:col-span-8">
            {!cart || cart.items.length === 0 ? (
              <div className="rounded-3xl border border-slate-200/80 bg-white p-12 text-center shadow-sm space-y-4">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-slate-100 text-slate-700">
                  <svg className="h-8 w-8 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h3 className="text-base font-bold text-slate-900">El carrito del cliente está vacío</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  El cliente no tiene productos agregados actualmente. Puedes agregar productos al carrito utilizando el botón superior.
                </p>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
                >
                  + Agregar Producto al Carrito
                </button>
              </div>
            ) : (
              cart.items.map((item) => (
                <AssistedCartItemRow
                  key={item.id}
                  item={item}
                  isUpdating={isUpdating}
                  onUpdateQuantity={handleUpdateQuantity}
                  onRemoveItem={handleRemoveItem}
                />
              ))
            )}
          </div>

          {/* Right Column: Modular Order Summary */}
          <div className="space-y-4 lg:col-span-4">
            <AssistedCartSummary
              cart={cart}
              onCloseSession={() => setIsCloseModalOpen(true)}
            />
          </div>
        </div>

        {/* Modular Quick Add Product Modal */}
        <QuickAddProductModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          products={catalogProducts}
          selectedSkuCode={selectedSkuCode}
          setSelectedSkuCode={setSelectedSkuCode}
          quantity={addQuantity}
          setQuantity={setAddQuantity}
          onSubmit={handleAddProductSubmit}
          isAdding={isAddingProduct}
        />

        {/* Modular Close Session Modal (Replaces native prompt) */}
        <CloseSessionModal
          isOpen={isCloseModalOpen}
          onClose={() => setIsCloseModalOpen(false)}
          onConfirm={handleCloseSessionConfirm}
          customerName={customer?.fullName}
        />

        {/* Modular Confirm Clear Cart Modal (Replaces native confirm) */}
        <ConfirmClearCartModal
          isOpen={isClearModalOpen}
          onClose={() => setIsClearModalOpen(false)}
          onConfirm={handleClearCart}
          customerName={customer?.fullName}
        />
      </div>
    </RoleGuard>
  );
}
