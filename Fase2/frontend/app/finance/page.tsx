'use client';

import React from 'react';
import { ModulePlaceholder } from '../ui/module-placeholder';
import { RoleGuard } from '../features/auth';

export default function FinancePage() {
  return (
    <RoleGuard allowedRoles={['FINANCE', 'ADMIN']}>
      <ModulePlaceholder
        eyebrow="Finanzas y auditoría"
        title="Conciliación y registros"
        description="Evidencia de cobros, facturación SAT, exportación para AS/400 e historial inmutable."
      />
    </RoleGuard>
  );
}
