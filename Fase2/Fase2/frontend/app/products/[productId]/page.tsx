'use client';

import React, { Suspense } from 'react';
import { ProductDetailScreen } from './components/product-detail-screen';
import { ProductDetailSkeleton } from './components/product-detail-skeleton';

export default function ProductDetailPage() {
  return (
    <Suspense fallback={<ProductDetailSkeleton />}>
      <ProductDetailScreen />
    </Suspense>
  );
}
