'use client';

import axios from 'axios';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useSession } from '../../auth';
import {
  addCartItem,
  clearCurrentCart,
  fetchCurrentCart,
  removeCartItem,
  updateCartItem,
} from '../api/cart.api';
import type { Cart } from '../model/cart.types';

interface CartContextValue {
  cart: Cart | null;
  itemsCount: number;
  isLoading: boolean;
  isUpdating: boolean;
  error: string | null;
  conflictError: string | null;
  addToCart: (skuIdOrCode: string, quantity?: number) => Promise<boolean>;
  updateQuantity: (skuIdOrCode: string, quantity: number) => Promise<boolean>;
  removeItem: (skuIdOrCode: string) => Promise<boolean>;
  clearCart: () => Promise<boolean>;
  refreshCart: () => Promise<void>;
  dismissConflict: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

function isConflict(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 409;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, accessToken } = useSession();
  const [cart, setCart] = useState<Cart | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated || !accessToken) {
      setCart(null);
      return;
    }
    const token = accessToken;

    setIsLoading(true);
    try {
      setCart(await fetchCurrentCart(token));
      setConflictError(null);
      setError(null);
    } catch {
      setError('No fue posible consultar el carrito. Intenta nuevamente.');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, isAuthenticated]);

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  const executeMutation = useCallback(
    async (mutation: () => Promise<Cart>): Promise<boolean> => {
      if (!isAuthenticated || !accessToken) return false;
      const token = accessToken;

      setIsUpdating(true);
      try {
        setCart(await mutation());
        setError(null);
        return true;
      } catch (error) {
        if (isConflict(error)) {
          setConflictError(
            'El carrito fue modificado desde otro canal. Se actualizó la última versión.',
          );
          await refreshCart();
          return false;
        }
        console.error('Cart mutation failed', error);
        setError('No fue posible actualizar el carrito. Intenta nuevamente.');
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [accessToken, isAuthenticated, refreshCart],
  );

  const addToCart = useCallback(
    (skuIdOrCode: string, quantity = 1) => {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          skuIdOrCode,
        );
      return executeMutation(() =>
        addCartItem({
          skuId: isUuid ? skuIdOrCode : undefined,
          skuCode: isUuid ? undefined : skuIdOrCode,
          quantity,
          expectedVersion: cart?.version,
        }, accessToken || ''),
      );
    },
    [accessToken, cart?.version, executeMutation],
  );

  const updateQuantity = useCallback(
    (skuIdOrCode: string, quantity: number) =>
      executeMutation(() =>
        updateCartItem(skuIdOrCode, {
          quantity,
          expectedVersion: cart?.version,
        }, accessToken || ''),
      ),
    [accessToken, cart?.version, executeMutation],
  );

  const removeItem = useCallback(
    (skuIdOrCode: string) =>
      executeMutation(() =>
        removeCartItem(skuIdOrCode, cart?.version, accessToken || ''),
      ),
    [accessToken, cart?.version, executeMutation],
  );

  const clearCart = useCallback(
    () => executeMutation(() => clearCurrentCart(cart?.version, accessToken || '')),
    [accessToken, cart?.version, executeMutation],
  );

  const value = useMemo(
    () => ({
      cart,
      itemsCount: cart?.totalItems ?? 0,
      isLoading,
      isUpdating,
      error,
      conflictError,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      refreshCart,
      dismissConflict: () => setConflictError(null),
    }),
    [
      addToCart,
      cart,
      clearCart,
      conflictError,
      error,
      isLoading,
      isUpdating,
      refreshCart,
      removeItem,
      updateQuantity,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
