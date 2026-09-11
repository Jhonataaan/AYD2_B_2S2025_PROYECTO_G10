'use client';

import React from 'react';
import { ModulePlaceholder } from '../ui/module-placeholder';
import { RoleGuard } from '../features/auth';

export default function SupportPage() {
  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <ModulePlaceholder
        eyebrow="Atención al cliente"
        title="Gestión de incidencias y clientes"
        description="Consulta asistida, compras por canal telefónico, cambios, devoluciones y reembolsos autorizados."
      />
    </RoleGuard>
  );
}
