import { router } from 'expo-router';
import { NotificationPreferencesScreen } from '@/components/notifications/notification-preferences-screen';
export default function NotificationSettingsModal() {
  return <NotificationPreferencesScreen onClose={() => router.back()}/>;
}
