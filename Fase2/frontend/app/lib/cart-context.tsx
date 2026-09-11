'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useSession } from '../features/auth';

export interface CartItem {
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

export interface Cart {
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

interface CartContextType {
  cart: Cart | null;
  itemsCount: number;
  isLoading: boolean;
  isUpdating: boolean;
  conflictError: string | null;
  addToCart: (skuIdOrCode: string, quantity?: number) => Promise<boolean>;
  updateQuantity: (skuIdOrCode: string, quantity: number) => Promise<boolean>;
  removeItem: (skuIdOrCode: string) => Promise<boolean>;
  clearCart: () => Promise<boolean>;
  refreshCart: () => Promise<void>;
  dismissConflict: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, accessToken, user } = useSession();
  const [cart, setCart] = useState<Cart | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const fetchCart = useCallback(async () => {
    if (!isAuthenticated || !accessToken) {
      setCart(null);
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/carts/current', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (res.ok) {
        const data = await res.json();
        setCart(data);
        setConflictError(null);
      }
    } catch (err) {
      console.error('Error fetching cart:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, accessToken]);

  useEffect(() => {
    fetchCart();
  }, [fetchCart]);

  const addToCart = useCallback(
    async (skuIdOrCode: string, quantity = 1): Promise<boolean> => {
      if (!isAuthenticated || !accessToken) return false;

      setIsUpdating(true);
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(skuIdOrCode);
        const payload = {
          skuId: isUuid ? skuIdOrCode : undefined,
          skuCode: !isUuid ? skuIdOrCode : undefined,
          quantity,
          expectedVersion: cart?.version,
        };

        const res = await fetch('/api/carts/current/items', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(payload),
        });

        if (res.status === 409) {
          setConflictError(
            'El carrito fue modificado desde otro canal (ej. Atención Telefónica o Móvil). Hemos recargado la última versión.',
          );
          await fetchCart();
          return false;
        }

        if (!res.ok) {
          throw new Error('Error al agregar ítem al carrito');
        }

        const updatedCart = await res.json();
        setCart(updatedCart);
        return true;
      } catch (err) {
        console.error('Error adding to cart:', err);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [isAuthenticated, accessToken, cart?.version, fetchCart],
  );

  const updateQuantity = useCallback(
    async (skuIdOrCode: string, quantity: number): Promise<boolean> => {
      if (!isAuthenticated || !accessToken) return false;

      setIsUpdating(true);
      try {
        const res = await fetch(`/api/carts/current/items/${encodeURIComponent(skuIdOrCode)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            quantity,
            expectedVersion: cart?.version,
          }),
        });

        if (res.status === 409) {
          setConflictError(
            'El carrito fue modificado desde otro canal. Se han actualizado los datos para evitar sobrescrituras.',
          );
          await fetchCart();
          return false;
        }

        if (!res.ok) {
          throw new Error('Error al actualizar cantidad');
        }

        const updatedCart = await res.json();
        setCart(updatedCart);
        return true;
      } catch (err) {
        console.error('Error updating quantity:', err);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [isAuthenticated, accessToken, cart?.version, fetchCart],
  );

  const removeItem = useCallback(
    async (skuIdOrCode: string): Promise<boolean> => {
      if (!isAuthenticated || !accessToken) return false;

      setIsUpdating(true);
      try {
        const queryParams = cart?.version ? `?expectedVersion=${cart.version}` : '';
        const res = await fetch(
          `/api/carts/current/items/${encodeURIComponent(skuIdOrCode)}${queryParams}`,
          {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );

        if (res.status === 409) {
          setConflictError('El carrito fue modificado desde otro canal.');
          await fetchCart();
          return false;
        }

        if (!res.ok) {
          throw new Error('Error al eliminar ítem');
        }

        const updatedCart = await res.json();
        setCart(updatedCart);
        return true;
      } catch (err) {
        console.error('Error removing item:', err);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [isAuthenticated, accessToken, cart?.version, fetchCart],
  );

  const clearCart = useCallback(async (): Promise<boolean> => {
    if (!isAuthenticated || !accessToken) return false;

    setIsUpdating(true);
    try {
      const queryParams = cart?.version ? `?expectedVersion=${cart.version}` : '';
      const res = await fetch(`/api/carts/current${queryParams}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (res.status === 409) {
        setConflictError('El carrito fue modificado desde otro canal.');
        await fetchCart();
        return false;
      }

      if (!res.ok) {
        throw new Error('Error al vaciar carrito');
      }

      const updatedCart = await res.json();
      setCart(updatedCart);
      return true;
    } catch (err) {
      console.error('Error clearing cart:', err);
      return false;
    } finally {
      setIsUpdating(false);
    }
  }, [isAuthenticated, accessToken, cart?.version, fetchCart]);

  const dismissConflict = useCallback(() => {
    setConflictError(null);
  }, []);

  const itemsCount = useMemo(() => {
    return cart?.totalItems || 0;
  }, [cart?.totalItems]);

  const value = useMemo(
    () => ({
      cart,
      itemsCount,
      isLoading,
      isUpdating,
      conflictError,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      refreshCart: fetchCart,
      dismissConflict,
    }),
    [
      cart,
      itemsCount,
      isLoading,
      isUpdating,
      conflictError,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      fetchCart,
      dismissConflict,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
