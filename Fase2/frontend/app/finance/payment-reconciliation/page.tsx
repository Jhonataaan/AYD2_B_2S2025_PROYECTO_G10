'use client';

import React from 'react';
import { RoleGuard } from '../../features/auth';
import { ReconciliationPanel } from '../../features/payment-reconciliation';

export default function FinancePaymentReconciliationPage() {
  return (
    <RoleGuard allowedRoles={['FINANCE', 'ADMIN']}>
      <ReconciliationPanel />
    </RoleGuard>
  );
}
