'use client';

import { RoleGuard } from '../../../features/auth';
import { PayklikSimulatorPanel } from '../../../features/payklik-simulator';

export default function AdminPayklikSimulatorPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <PayklikSimulatorPanel />
    </RoleGuard>
  );
}
