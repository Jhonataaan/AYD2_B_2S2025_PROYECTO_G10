'use client';

import React from 'react';
import { RoleGuard } from '../../features/auth';
import { PaymentAuditPanel } from '../../features/payment-audit';

export default function FinanceAuditPage() {
  return (
    <RoleGuard allowedRoles={['FINANCE', 'ADMIN']}>
      <PaymentAuditPanel />
    </RoleGuard>
  );
}
