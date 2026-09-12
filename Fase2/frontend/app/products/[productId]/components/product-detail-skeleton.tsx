import React from 'react';

export function ProductDetailSkeleton() {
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
