'use client';

import React from 'react';

export function CartSkeleton() {
  return (
    <div className="space-y-8 animate-pulse pb-12">
      {/* Title skeleton */}
      <div className="space-y-2 pt-2">
        <div className="h-8 w-48 rounded-xl bg-slate-200" />
        <div className="h-4 w-72 rounded bg-slate-200" />
      </div>

      {/* Grid skeleton */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="flex flex-col sm:flex-row items-center justify-between gap-5 rounded-3xl border border-slate-200 bg-white p-6"
            >
              <div className="flex items-center gap-5 w-full">
                <div className="h-24 w-24 rounded-2xl bg-slate-200 shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3 w-20 rounded bg-slate-200" />
                  <div className="h-5 w-48 rounded bg-slate-200" />
                  <div className="h-3 w-32 rounded bg-slate-200" />
                </div>
              </div>
              <div className="flex items-center gap-6 self-end sm:self-center">
                <div className="h-6 w-20 rounded bg-slate-200" />
                <div className="h-10 w-24 rounded-xl bg-slate-200" />
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="h-6 w-28 rounded bg-slate-200" />
            <div className="space-y-2">
              <div className="h-4 w-full rounded bg-slate-200" />
              <div className="h-4 w-full rounded bg-slate-200" />
              <div className="h-6 w-full rounded bg-slate-200" />
            </div>
            <div className="h-12 w-full rounded-xl bg-slate-200" />
          </div>
        </div>
      </div>
    </div>
  );
}
