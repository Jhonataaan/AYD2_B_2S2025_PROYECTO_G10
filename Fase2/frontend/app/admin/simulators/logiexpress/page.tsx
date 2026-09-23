'use client';

import React from 'react';
import { RoleGuard } from '../../../features/auth';
import { LogiexpressSimulatorPanel } from '../../../features/logiexpress-simulator';

export default function AdminLogiexpressSimulatorPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <LogiexpressSimulatorPanel />
    </RoleGuard>
  );
}
