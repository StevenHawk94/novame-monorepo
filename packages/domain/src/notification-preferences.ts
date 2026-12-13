/** Account preferences, not device OS authorization. Shared by API and client. */
export const NOTIFICATION_CATEGORIES = [
  ['affection', 'Affection received', '❤️'],
  ['surprises', 'Surprises received', '🎁'],
  ['touchNotes', 'Touch Notes received', '💓'],
  ['gifts', 'Gifts from your partner', '🎁'],
  ['games', 'Game invites from your partner', '🎮'],
  ['adventureCompleted', 'Adventure completed', '🪏'],
  ['partnerMoments', 'Your partner’s daily moments', '📔'],
  ['adventureInvites', 'Adventure invitations from your partner', '🧭'],
] as const;
export type NotificationCategory = typeof NOTIFICATION_CATEGORIES[number][0];
export type NotificationPreferences = {
  categories: Record<NotificationCategory, boolean>;
  dailyReminder: { enabled: boolean; hour: number; min: number };
};
export function defaultNotificationPreferences(): NotificationPreferences {
  return { categories: Object.fromEntries(NOTIFICATION_CATEGORIES.map(([key]) => [key, true])) as NotificationPreferences['categories'],
    dailyReminder: { enabled: true, hour: 20, min: 0 } };
}
export function validNotificationPreferences(value: unknown): value is NotificationPreferences {
  if (!value || typeof value !== 'object') return false;
  const v = value as NotificationPreferences, d = v.dailyReminder;
  return Object.keys(v).length===2 && !!v.categories && Object.keys(v.categories).length === NOTIFICATION_CATEGORIES.length
    && NOTIFICATION_CATEGORIES.every(([key]) => typeof v.categories[key] === 'boolean')
    && !!d && Object.keys(d).length===3 && typeof d.enabled === 'boolean' && Number.isInteger(d.hour) && d.hour >= 0 && d.hour <= 23
    && Number.isInteger(d.min) && d.min >= 0 && d.min <= 59;
}
export const NOTIFICATION_EVENT_CATEGORY: Record<string, NotificationCategory | 'dailyReminder'> = {
  affection_received: 'affection', surprise_received: 'surprises', plushie_touch: 'touchNotes', gift_received: 'gifts',
  game_invite: 'games', press_pass_nudge: 'games', game_ready: 'games', date_ideas_invite: 'games', date_ideas_result: 'games', adventure_completed: 'adventureCompleted', partner_daily_moment: 'partnerMoments',
  adventure_invite: 'adventureInvites', adventure_reminder: 'dailyReminder',
};
export function notificationTimeLabel(hour: number, min: number) {
  return `${hour % 12 || 12}:${String(min).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}
