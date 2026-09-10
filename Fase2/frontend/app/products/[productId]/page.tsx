'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { LocationAvailabilitySlot } from '../../ui/location-availability-slot';
import { ProductIcon } from '../../ui/product-icon';
import { useCart } from '../../lib/cart-context';

interface Sku {
  id: string;
  code: string;
  name: string;
  attributes: Record<string, string>;
  imageUrl?: string;
  price: {
    amount: number;
    currency: string;
    formatted: string;
  };
  active: boolean;
}

interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand?: string;
  imageUrl?: string;
  category: {
    id: string;
    name: string;
    slug: string;
    icon?: string;
  };
  skus: Sku[];
  active: boolean;
}

export default function ProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const productId = params?.productId as string;
  const { addToCart } = useCart();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [selectedSkuIndex, setSelectedSkuIndex] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isError, setIsError] = useState<boolean>(false);
  const [isAddingToCart, setIsAddingToCart] = useState<boolean>(false);
  const [cartSuccessMessage, setCartSuccessMessage] = useState<string | null>(null);
  const [cartErrorMessage, setCartErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    async function loadProduct() {
      if (!productId) return;
      setIsLoading(true);
      setIsError(false);

      try {
        const res = await fetch(`/api/products/${productId}`);
        if (!res.ok) {
          throw new Error('Producto no encontrado');
        }
        const data: ProductDetail = await res.json();
        setProduct(data);
        setSelectedSkuIndex(0);
      } catch (err) {
        console.error('Error loading product detail:', err);
        setIsError(true);
      } finally {
        setIsLoading(false);
      }
    }

    loadProduct();
  }, [productId]);

  const selectedSku = useMemo(() => {
    if (!product || !product.skus || product.skus.length === 0) return null;
    return product.skus[selectedSkuIndex] || product.skus[0];
  }, [product, selectedSkuIndex]);

  const handleAddToCart = async () => {
    if (!selectedSku || !product) return;

    setIsAddingToCart(true);
    setCartSuccessMessage(null);
    setCartErrorMessage(null);

    try {
      await addToCart(selectedSku.code, quantity);
      setCartSuccessMessage(
        `¡${quantity} ${quantity === 1 ? 'unidad agregada' : 'unidades agregadas'} al carrito!`
      );
      setTimeout(() => {
        setCartSuccessMessage(null);
      }, 4000);
    } catch (err: any) {
      console.error('Error adding to cart:', err);
      setCartErrorMessage(err.message || 'No se pudo agregar al carrito. Verifica tu sesión.');
      setTimeout(() => {
        setCartErrorMessage(null);
      }, 5000);
    } finally {
      setIsAddingToCart(false);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-8 py-6">
        <div className="h-4 w-48 animate-pulse rounded bg-slate-200" />
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="h-96 rounded-3xl bg-slate-200 lg:col-span-7 animate-pulse" />
          <div className="space-y-4 lg:col-span-5">
            <div className="h-6 w-24 rounded bg-slate-200 animate-pulse" />
            <div className="h-10 w-3/4 rounded bg-slate-200 animate-pulse" />
            <div className="h-8 w-1/3 rounded bg-slate-200 animate-pulse" />
            <div className="h-20 w-full rounded bg-slate-200 animate-pulse" />
            <div className="h-32 w-full rounded-2xl bg-slate-200 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center space-y-4">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-50 text-amber-600">
          <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Producto no encontrado</h1>
        <p className="text-sm text-slate-500">
          El producto solicitado no existe o no se encuentra activo en el catálogo de MegaStore.
        </p>
        <div className="pt-2">
          <Link
            href="/products"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            ← Volver al catálogo de productos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16 pt-2">
      {/* Breadcrumb Navigation */}
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/products" className="hover:text-slate-900 transition">
          Tienda
        </Link>
        <span>/</span>
        <Link
          href={`/products?category=${product.category?.slug}`}
          className="hover:text-slate-900 transition"
        >
          {product.category?.name || 'Categoría'}
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900 line-clamp-1">{product.name}</span>
      </nav>

      {/* Main Product Layout matching Mockup 00b */}
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
        {/* Left Visual Column */}
        <div className="flex flex-col sm:flex-row gap-4 lg:col-span-7">
          {/* Thumbnail list (Mockup strip) */}
          <div className="flex sm:flex-col gap-3 order-2 sm:order-1">
            {[0, 1, 2].map((idx) => {
              const skuForThumb = product.skus[idx] || product.skus[0];
              const isSelectedThumb = idx === selectedSkuIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedSkuIndex(idx < product.skus.length ? idx : 0)}
                  className={`flex h-16 w-16 items-center justify-center rounded-2xl border transition ${
                    isSelectedThumb
                      ? 'border-slate-800 bg-white shadow-sm ring-2 ring-slate-800/10'
                      : 'border-slate-200 bg-slate-50 hover:bg-white'
                  }`}
                >
                  <ProductIcon
                    icon={product.imageUrl || product.slug}
                    className="h-7 w-7 text-slate-700"
                  />
                </button>
              );
            })}
          </div>

          {/* Large Main Product Box */}
          <div className="relative flex min-h-[380px] sm:min-h-[440px] flex-1 items-center justify-center rounded-3xl bg-slate-100/80 p-8 order-1 sm:order-2">
            <div className="flex h-56 w-56 items-center justify-center rounded-full bg-white shadow-sm">
              <ProductIcon
                icon={product.imageUrl || product.slug}
                className="h-28 w-28 text-slate-800"
              />
            </div>

            <div className="absolute bottom-4 flex items-center gap-1.5 rounded-full bg-white/90 backdrop-blur px-3 py-1 text-[11px] font-medium text-slate-600 shadow-sm border border-slate-200/50">
              <svg className="h-3.5 w-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" />
              </svg>
              <span>Selecciona una imagen para ampliar</span>
            </div>
          </div>
        </div>

        {/* Right Details Column */}
        <div className="space-y-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              {product.brand && (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  {product.brand}
                </span>
              )}
              {selectedSku && (
                <span className="text-xs font-mono font-semibold text-slate-400">
                  SKU {selectedSku.code}
                </span>
              )}
            </div>

            <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {product.name}
            </h1>

            {/* Stars & Reviews */}
            <div className="mt-2 flex items-center gap-2">
              <div className="flex text-amber-400 text-sm">
                {'★'.repeat(5)}
              </div>
              <span className="text-xs font-semibold text-slate-700">4.8</span>
              <span className="text-xs text-slate-400">· 126 opiniones</span>
            </div>

            {/* Price Display */}
            <div className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900">
              {selectedSku?.price.formatted || 'Q 0.00'}
            </div>

            {/* Description */}
            <p className="mt-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
              {product.description}
            </p>
          </div>

          {/* SKU / Variant Selector */}
          {product.skus && product.skus.length > 1 && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-800">
                Selecciona tu variante:
              </div>
              <div className="flex flex-wrap gap-2.5">
                {product.skus.map((sku, index) => {
                  const isSelected = index === selectedSkuIndex;
                  const colorHex = sku.attributes?.hex;
                  const colorName = sku.attributes?.color;

                  if (colorHex) {
                    return (
                      <button
                        key={sku.id}
                        type="button"
                        onClick={() => setSelectedSkuIndex(index)}
                        title={sku.name}
                        className={`group flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          isSelected
                            ? 'border-slate-800 bg-white shadow-sm ring-2 ring-slate-800/10 text-slate-900'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                        }`}
                      >
                        <span
                          className="h-4 w-4 rounded-full border border-black/10 shadow-inner"
                          style={{ backgroundColor: colorHex }}
                        />
                        <span>{colorName || sku.name}</span>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={sku.id}
                      type="button"
                      onClick={() => setSelectedSkuIndex(index)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        isSelected
                          ? 'border-slate-800 bg-slate-900 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {sku.name || sku.code}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* SGO2-8 Extension Slot: Location & Availability */}
          <LocationAvailabilitySlot
            productId={product.id}
            selectedSkuId={selectedSku?.id}
          />

          {/* Success Toast */}
          {cartSuccessMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 animate-fade-in flex items-center gap-2">
              <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span>{cartSuccessMessage}</span>
            </div>
          )}

          {/* Error Toast */}
          {cartErrorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 animate-fade-in flex items-center gap-2">
              <svg className="h-4 w-4 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span>{cartErrorMessage}</span>
            </div>
          )}

          {/* Quantity Selector & Add to Cart Action */}
          <div className="flex items-center gap-3 pt-2">
            {/* Quantity */}
            <div className="flex h-12 items-center rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
              <button
                type="button"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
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
                onClick={() => setQuantity((q) => q + 1)}
                aria-label="Aumentar cantidad"
                className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                +
              </button>
            </div>

            {/* Add to Cart Button */}
            <button
              type="button"
              disabled={isAddingToCart}
              onClick={handleAddToCart}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#475569] px-6 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#334155] active:scale-[0.99] disabled:opacity-60"
            >
              {isAddingToCart ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Agregando...</span>
                </>
              ) : (
                <>
                  <span>Agregar al carrito</span>
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
                    />
                  </svg>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
