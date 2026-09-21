import { RoleGuard } from '../../features/auth';
import { NotificationsScreen } from '../../features/notifications';

export default function AccountNotificationsPage() {
  return (
    <RoleGuard allowedRoles={['CLIENT']}>
      <NotificationsScreen />
    </RoleGuard>
  );
}
