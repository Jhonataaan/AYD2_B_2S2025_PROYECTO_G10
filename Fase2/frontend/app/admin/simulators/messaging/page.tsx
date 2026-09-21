'use client';

import { RoleGuard } from '../../../features/auth';
import { MessagingSimulatorPanel } from '../../../features/messaging-simulator';

export default function AdminMessagingSimulatorPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <MessagingSimulatorPanel />
    </RoleGuard>
  );
}
