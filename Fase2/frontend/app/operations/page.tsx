'use client';

import React from 'react';
import { ModulePlaceholder } from '../ui/module-placeholder';
import { RoleGuard } from '../ui/role-guard';

export default function OperationsPage() {
  return (
    <RoleGuard allowedRoles={['LOGISTICS', 'ADMIN']}>
      <ModulePlaceholder
        eyebrow="Operaciones e inventario"
        title="Centros de distribución y tiendas"
        description="Existencias consolidadas, reservas activas, despacho y recepción de devoluciones."
      />
    </RoleGuard>
  );
}
