/** Optimistic presentation only; the accepted server deadline always wins. */
export const ADVENTURE_FREE_DURATION_MS = 6 * 60 * 60 * 1000;
export const ADVENTURE_PLUS_DURATION_MS = 3 * 60 * 60 * 1000;
export function adventureDurationMs(hasPlus: boolean) {
  // Matches supabase/qa/adventure-20s.sql. Keep the public builds and mixed configs on normal timing.
  if (typeof process !== 'undefined'
    && process.env.EXPO_PUBLIC_API_URL === 'https://burrow-api-qa.vercel.app'
    && process.env.EXPO_PUBLIC_SUPABASE_URL === 'https://gutuvsmuyxspgeaqgajh.supabase.co'
    && Date.now() < Date.parse('2026-12-18T08:00:00Z')) return 20_000;
  return hasPlus ? ADVENTURE_PLUS_DURATION_MS : ADVENTURE_FREE_DURATION_MS;
}
