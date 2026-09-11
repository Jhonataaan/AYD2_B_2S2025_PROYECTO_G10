'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth-context';
import { RoleGuard } from '../../../ui/role-guard';
import { CustomerProfileCard } from '../../components/customer-profile-card';
import { CustomerCartPreviewCard } from '../../components/customer-cart-preview-card';
import { CustomerHistoryTabs } from '../../components/customer-history-tabs';

interface CustomerDetail {
  customer: {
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
  };
  activeCart?: {
    id: string;
    version: number;
    totalItems: number;
    totalAmount: number;
    formattedTotal: string;
    lastChannel: string;
    updatedAt: string;
  };
  recentSessions: Array<{
    id: string;
    agentId: string;
    agentName: string;
    channel: string;
    status: string;
    correlationId: string;
    notes?: string;
    startedAt: string;
    endedAt?: string;
  }>;
  recentAuditLogs: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    channel: string;
    correlationId?: string;
    createdAt: string;
  }>;
}

export default function CustomerDetailPage() {
  const params = useParams();
  const router = useRouter();
  const customerId = params?.customerId as string;
  const { accessToken } = useAuth();

  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [sessionNotes, setSessionNotes] = useState('');
  const [sessionError, setSessionError] = useState<string | null>(null);

  useEffect(() => {
    async function loadCustomer() {
      if (!customerId || !accessToken) return;
      setIsLoading(true);
      setIsError(false);

      try {
        const res = await fetch(`/api/support/customers/${customerId}`, {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });

        if (!res.ok) {
          throw new Error('Cliente no encontrado');
        }

        const data: CustomerDetail = await res.json();
        setDetail(data);
      } catch (err) {
        console.error('Error fetching customer detail:', err);
        setIsError(true);
      } finally {
        setIsLoading(false);
      }
    }

    loadCustomer();
  }, [customerId, accessToken]);

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !accessToken) return;

    setIsStartingSession(true);
    setSessionError(null);
    try {
      const res = await fetch('/api/support/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          customerId,
          notes: sessionNotes || 'Atención telefónica de carrito',
        }),
      });

      if (res.ok) {
        router.push(`/support/customers/${customerId}/cart`);
      } else {
        setSessionError('No se pudo iniciar la sesión de atención telefónica. Por favor, reintente.');
      }
    } catch (err) {
      console.error('Error starting support session:', err);
      setSessionError('Error de red al intentar iniciar la sesión.');
    } finally {
      setIsStartingSession(false);
    }
  };

  if (isLoading) {
    return (
      <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
        <div className="mx-auto max-w-5xl space-y-6 py-8">
          <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-44 rounded-3xl bg-slate-200 animate-pulse" />
          <div className="h-64 rounded-3xl bg-slate-200 animate-pulse" />
        </div>
      </RoleGuard>
    );
  }

  if (isError || !detail) {
    return (
      <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
        <div className="mx-auto max-w-xl py-16 text-center space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Cliente no encontrado</h1>
          <p className="text-xs text-slate-500">
            El perfil de cliente solicitado no existe o no se pudo cargar.
          </p>
          <Link
            href="/support/customers"
            className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            ← Volver al buscador
          </Link>
        </div>
      </RoleGuard>
    );
  }

  const { customer, activeCart, recentSessions, recentAuditLogs } = detail;

  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <div className="mx-auto max-w-5xl space-y-6 pb-16 pt-2">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Ruta" className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/support/customers" className="hover:text-slate-900 transition">
            Atención de clientes
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-900">{customer.fullName}</span>
        </nav>

        {sessionError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800 shadow-sm flex items-center justify-between">
            <span>{sessionError}</span>
            <button
              type="button"
              onClick={() => setSessionError(null)}
              className="font-bold text-rose-900 underline ml-3"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Modular Customer Profile Card */}
        <CustomerProfileCard
          customer={customer}
          sessionNotes={sessionNotes}
          onNotesChange={setSessionNotes}
          onStartSession={handleStartSession}
          isStartingSession={isStartingSession}
        />

        {/* Modular Omnichannel Cart Status Card */}
        <CustomerCartPreviewCard activeCart={activeCart} />

        {/* Modular History & Audit Tabs */}
        <CustomerHistoryTabs
          recentSessions={recentSessions}
          recentAuditLogs={recentAuditLogs}
        />
      </div>
    </RoleGuard>
  );
}
