import React from 'react';

export function CatalogSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="animate-pulse rounded-3xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex gap-4">
            <div className="h-32 w-32 rounded-2xl bg-slate-200" />
            <div className="flex-1 space-y-3">
              <div className="h-3 w-1/3 rounded bg-slate-200" />
              <div className="h-5 w-3/4 rounded bg-slate-200" />
              <div className="h-6 w-1/2 rounded bg-slate-200" />
            </div>
          </div>
          <div className="h-9 w-full rounded-xl bg-slate-200" />
        </div>
      ))}
    </div>
  );
}
