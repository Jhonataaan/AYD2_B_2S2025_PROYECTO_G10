'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { useProductDetail } from '../../../features/catalog';
import { useProductSelection } from '../hooks/use-product-selection';
import { LocationAvailabilitySlot } from './location-availability-slot';
import { ProductBreadcrumb } from './product-breadcrumb';
import { ProductDetailSkeleton } from './product-detail-skeleton';
import { ProductGallery } from './product-gallery';
import { ProductInfo } from './product-info';
import { ProductNotFoundState } from './product-not-found-state';
import { ProductAddCartAction } from './product-add-cart-action';
import { ProductVariantSelector } from './product-variant-selector';

export function ProductDetailScreen() {
  const params = useParams();
  const productId = params?.productId as string;

  const { product, isLoading, isError } = useProductDetail(productId);

  const {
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
  } = useProductSelection(product);

  if (isLoading) {
    return <ProductDetailSkeleton />;
  }

  if (isError || !product) {
    return <ProductNotFoundState />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16 pt-2">
      {/* Breadcrumb Navigation */}
      <ProductBreadcrumb
        productName={product.name}
        categoryName={product.category?.name}
        categorySlug={product.category?.slug}
      />

      {/* Main Product Layout matching Mockup 00b */}
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
        {/* Left Visual Column */}
        <ProductGallery
          product={product}
          selectedIndex={selectedSkuIndex}
          onSelectIndex={handleSelectSku}
        />

        {/* Right Details Column */}
        <div className="space-y-6 lg:col-span-5">
          <ProductInfo product={product} selectedSku={selectedSku} />

          {/* SKU / Variant Selector */}
          <ProductVariantSelector
            skus={product.skus}
            selectedIndex={selectedSkuIndex}
            onSelectIndex={handleSelectSku}
          />

          {/* SGO2-8 Extension Slot: Location & Availability */}
          <LocationAvailabilitySlot
            productId={product.id}
            selectedSkuId={selectedSku?.id}
          />

          {/* Quantity Selector & Add to Cart Action */}
          <ProductAddCartAction
            quantity={quantity}
            isAddingToCart={isAddingToCart}
            cartSuccessMessage={cartSuccessMessage}
            cartErrorMessage={cartErrorMessage}
            onDecreaseQuantity={handleDecreaseQuantity}
            onIncreaseQuantity={handleIncreaseQuantity}
            onChangeQuantity={handleSetQuantity}
            onAddToCart={handleAddToCart}
          />
        </div>
      </div>
    </div>
  );
}
