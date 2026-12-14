import { router } from 'expo-router';
import { showAccountSafety } from '@/components/auth/account-connection-dialogs';
import { haptics } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';

// Both welcome paths verify the guest after the bonus UI has finished.
// The caller owns session identity and, for a shared seat, relationship scope.
export function promptPlusAccountSafety(owner: string, isCurrent: () => boolean) {
  if (!isCurrent()) return;
  void supabase.auth.getUser().then(({ data }) => {
    const user = data.user;
    if (!isCurrent() || user?.id !== owner || user.is_anonymous !== true) return;
    setTimeout(() => {
      if (!isCurrent()) return;
      showAccountSafety(() => {
        if (!isCurrent()) return;
        void haptics.pageOpen();
        router.push({
          pathname: '/(main)/(modals)/connect-account',
          params: { source: 'post-purchase' },
        } as never);
      });
    }, 450);
  }).catch(() => {
    console.warn('[paywall] account safety check failed');
  });
}
