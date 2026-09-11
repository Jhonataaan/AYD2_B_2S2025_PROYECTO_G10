'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth-context';
import { RoleGuard } from '../../ui/role-guard';
import { CustomerSearchBar } from '../components/customer-search-bar';
import { CustomerListRow } from '../components/customer-list-row';

interface CustomerItem {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  identifier?: string;
  nit?: string;
  cui?: string;
  phone?: string;
  address?: string;
  createdAt: string;
  hasActiveCart: boolean;
  activeCartItemsCount: number;
  activeCartTotal: {
    amount: number;
    currency: string;
    formatted: string;
  };
}

interface SearchResponse {
  items: CustomerItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export default function SupportCustomersPage() {
  const { accessToken } = useAuth();
  const router = useRouter();

  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [startingCustomerId, setStartingCustomerId] = useState<string | null>(null);

  const fetchCustomers = async (queryStr: string, pageNum: number) => {
    if (!accessToken) return;
    setIsLoading(true);
    try {
      const q = encodeURIComponent(queryStr.trim());
      const res = await fetch(`/api/support/customers?query=${q}&page=${pageNum}&limit=10`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err) {
      console.error('Error fetching customers:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers(searchTerm, page);
  }, [accessToken, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchCustomers(searchTerm, 1);
  };

  const handleSelectSuggestion = (suggestion: string) => {
    setSearchTerm(suggestion);
    setPage(1);
    fetchCustomers(suggestion, 1);
  };

  const handleQuickStartSession = async (customerId: string) => {
    if (!accessToken) return;
    setStartingCustomerId(customerId);
    try {
      const res = await fetch('/api/support/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          customerId,
          notes: 'Inicio de atención telefónica desde buscador',
        }),
      });

      if (res.ok) {
        router.push(`/support/customers/${customerId}/cart`);
      } else {
        router.push(`/support/customers/${customerId}`);
      }
    } catch (err) {
      console.error('Error starting support session:', err);
      router.push(`/support/customers/${customerId}`);
    } finally {
      setStartingCustomerId(null);
    }
  };

  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <div className="mx-auto max-w-6xl space-y-6 pb-16 pt-2">
        {/* Header Hero */}
        <div className="rounded-3xl border border-slate-700 bg-slate-900 p-6 sm:p-8 text-white shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 border border-slate-700 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Canal de Atención Telefónica (CALL_CENTER)
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Atención y Búsqueda de Clientes
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Localiza clientes por nombre, correo, teléfono, NIT, CUI o carnet. Inicia una sesión de atención telefónica para gestionar su carrito unificado en tiempo real con auditoría de canal.
              </p>
            </div>
          </div>
        </div>

        {/* Modular Search Bar */}
        <CustomerSearchBar
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          onSearchSubmit={handleSearchSubmit}
          onSelectSuggestion={handleSelectSuggestion}
        />

        {/* Results List */}
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/50">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Resultados encontrados ({data?.total ?? 0})
            </div>
            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-slate-700 font-semibold">
                <div className="h-3 w-3 animate-spin rounded-full border-2 border-slate-800 border-t-transparent" />
                <span>Buscando...</span>
              </div>
            )}
          </div>

          {!isLoading && data?.items.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-700">No se encontraron clientes</p>
              <p className="text-xs text-slate-500">Intenta con otro término o consulta por NIT/CUI.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data?.items.map((cust) => (
                <CustomerListRow
                  key={cust.id}
                  customer={cust}
                  isStartingSession={startingCustomerId === cust.id}
                  onQuickStartSession={handleQuickStartSession}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {data && data.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-6 py-3.5 bg-slate-50/50">
              <span className="text-xs text-slate-500">
                Página {data.page} de {data.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </RoleGuard>
  );
}
