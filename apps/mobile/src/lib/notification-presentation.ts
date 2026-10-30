/** Expo invokes this presentation handler in the foreground. No replay queue. */
export const foregroundNotificationPresentation = () => ({
  shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: false,
});
