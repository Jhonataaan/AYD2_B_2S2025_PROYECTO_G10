'use client';

import { useMemo, useState } from 'react';
import type { ProductDetail } from '../../../features/catalog';
import { useCart } from '../../../lib/cart-context';
import { getSelectedSku } from '../lib/product-detail-helpers';

export function useProductSelection(product: ProductDetail | null) {
  const { addToCart } = useCart();
  const [selectedSkuIndex, setSelectedSkuIndex] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(1);
  const [isAddingToCart, setIsAddingToCart] = useState<boolean>(false);
  const [cartSuccessMessage, setCartSuccessMessage] = useState<string | null>(null);
  const [cartErrorMessage, setCartErrorMessage] = useState<string | null>(null);

  const selectedSku = useMemo(() => {
    return getSelectedSku(product?.skus, selectedSkuIndex);
  }, [product?.skus, selectedSkuIndex]);

  const handleSelectSku = (index: number) => {
    setSelectedSkuIndex(index);
  };

  const handleDecreaseQuantity = () => {
    setQuantity((q) => Math.max(1, q - 1));
  };

  const handleIncreaseQuantity = () => {
    setQuantity((q) => Math.min(999, q + 1));
  };

  const handleSetQuantity = (val: number) => {
    setQuantity(Math.max(1, Math.min(999, Math.floor(val) || 1)));
  };

  const handleAddToCart = async () => {
    if (!selectedSku || !product) return;

    setIsAddingToCart(true);
    setCartSuccessMessage(null);
    setCartErrorMessage(null);

    try {
      await addToCart(selectedSku.code, quantity);
      setCartSuccessMessage(
        `¡${quantity} ${quantity === 1 ? 'unidad agregada' : 'unidades agregadas'} al carrito!`,
      );
      setTimeout(() => {
        setCartSuccessMessage(null);
      }, 4000);
    } catch (err: any) {
      console.error('Error adding to cart:', err);
      setCartErrorMessage(
        err.message || 'No se pudo agregar al carrito. Verifica tu sesión.',
      );
      setTimeout(() => {
        setCartErrorMessage(null);
      }, 5000);
    } finally {
      setIsAddingToCart(false);
    }
  };

  return {
    selectedSkuIndex,
    selectedSku,
    quantity,
    isAddingToCart,
    cartSuccessMessage,
    cartErrorMessage,
    handleSelectSku,
    handleDecreaseQuantity,
    handleIncreaseQuantity,
    handleSetQuantity,
    handleAddToCart,
  };
}
