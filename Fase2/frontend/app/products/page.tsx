'use client';

import React, { Suspense } from 'react';
import { CatalogScreen } from './components/catalog-screen';
import { CatalogSkeleton } from './components/catalog-skeleton';

export default function ProductsPage() {
  return (
    <Suspense fallback={<CatalogSkeleton />}>
      <CatalogScreen />
    </Suspense>
  );
}
