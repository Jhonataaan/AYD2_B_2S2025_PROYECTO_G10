'use client';

import { useParams } from 'next/navigation';
import { RoleGuard } from '../../../features/auth';
import { OutboxJobDetailPanel } from '../../../features/outbox';

export default function AdminOutboxJobPage() {
  const { jobId } = useParams<{ jobId: string }>();

  return (
    <RoleGuard allowedRoles={['ADMIN']}>
      <OutboxJobDetailPanel jobId={jobId} />
    </RoleGuard>
  );
}
