import { appAlert } from '@/components/ui/app-dialog';

export function showAccountSafety(onConnect?: () => void, onClose?: () => void) {
  appAlert(
    'Keep your account safe',
    'We recommend you to connect an account to help your data safe and recoverable.',
    [
      { text: 'Close', style: 'cancel', onPress: onClose },
      { text: 'Connect', onPress: onConnect },
    ],
  );
}

export function showAccountConnectionSuccess(mode: 'linked' | 'signedIn', onPress: () => void) {
  appAlert(
    mode === 'linked' ? 'Account Connected!' : 'Welcome back！',
    mode === 'linked' ? 'Enjoy your couple adventure in burrow.' : 'Your account and data has been restored.',
    [{ text: 'OK', onPress }],
  );
}
