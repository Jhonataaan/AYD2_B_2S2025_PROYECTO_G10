'use client';

import { RoleGuard } from '../../features/auth';
import { CustomerSearchScreen } from '../components/customer-search-screen';

export default function SupportCustomersPage() {
  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <CustomerSearchScreen />
    </RoleGuard>
  );
}
