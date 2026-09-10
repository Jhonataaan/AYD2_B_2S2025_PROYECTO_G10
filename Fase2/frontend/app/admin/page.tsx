'use client';

import React from 'react';
import { ModulePlaceholder } from '../ui/module-placeholder';
import { RoleGuard } from '../ui/role-guard';

export default function AdminPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <ModulePlaceholder
        eyebrow="Administración técnica"
        title="Simuladores y entorno"
        description="Estado de adaptadores, control de contingencias y supervisión de workers asíncronos."
      />
    </RoleGuard>
  );
}
