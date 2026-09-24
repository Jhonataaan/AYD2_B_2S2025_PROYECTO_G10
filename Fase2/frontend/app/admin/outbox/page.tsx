'use client';

import { RoleGuard } from '../../features/auth';
import { OutboxPanel } from '../../features/outbox';

export default function AdminOutboxPage() {
  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <OutboxPanel />
    </RoleGuard>
  );
}
