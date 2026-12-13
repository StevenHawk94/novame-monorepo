export const ONBOARDING_CREAM = '#FCF4E8';
export const ONBOARDING_INK = '#49270F';
export const ONBOARDING_SOIL = '#572B1A';
export const BURROW_LAUNCH_BACKGROUND = '#3f150b';
export const BURROW_LAUNCH_LOGO = require('../../assets/branding/splash-logo.png');
export const ONBOARDING_ART = {
  welcome: require('../../assets/icon.png'),
  wordmark: require('../../assets/burrow-webp/onboarding-pages/intro-wordmark.webp'),
  landscape: require('../../assets/burrow-webp/burrow-page/autumn-day.webp'),
};
export const ONBOARDING_PROGRESS_GAP = 20;
export const ONBOARDING_PROGRESS_HEIGHT = 9;
export const ONBOARDING_FEATURES = [
  { id: 'decorate', image: require('../../assets/burrow-webp/onboarding-pages/intro-decorate.webp'), title: 'Decorate Your Room', description: 'Make a cozy burrow for each of you, your way.' },
  { id: 'toy', image: require('../../assets/burrow-webp/onboarding-pages/intro-toy.webp'), title: 'Keep Them Close', description: 'Turn you and your babe into plushies to play with in your room.' },
  { id: 'doodle', image: require('../../assets/burrow-webp/onboarding-pages/intro-doodle.webp'), title: 'Doodle Live Note', description: 'Leave an animated love note on their screen.' },
  { id: 'surprise', image: require('../../assets/burrow-webp/onboarding-pages/intro-surprise.webp'), title: 'Make Their Day', description: 'Send a silly love meme with a sweet message to make them laugh.' },
  { id: 'moods', image: require('../../assets/burrow-webp/onboarding-pages/intro-moods.webp'), title: 'Sync Your Mood', description: 'Stay connected by sharing how you both feel right now.' },
  { id: 'affection', image: require('../../assets/burrow-webp/onboarding-pages/intro-affection.webp'), title: 'Show Your Love', description: 'Send hugs, kisses & more your partner can see.' },
  { id: 'games', image: require('../../assets/burrow-webp/onboarding-pages/intro-games.webp'), title: 'Play and Feel Closer', description: 'Fun couple games to get to know each other better.' },
] as const;
export type OnboardingStep = 'start' | (typeof ONBOARDING_FEATURES)[number]['id'] | 'self-info' | 'profile-photo' | 'starter' | 'intro-surprise' | 'choose-bunny' | 'review' | 'pairing' | 'pairing-success' | 'paywall' | 'plans' | 'connect';
export const ONBOARDING_FLOW: OnboardingStep[] = ['start', ...ONBOARDING_FEATURES.map(page => page.id), 'starter', 'self-info', 'profile-photo', 'intro-surprise', 'choose-bunny', 'pairing', 'pairing-success', 'review', 'paywall', 'plans'];

export function onboardingBunnyAndReviewTitle(width: number, height: number) {
  return { top: Math.min(height * .14, 130), fontSize: Math.min(38, width * .074) };
}

/** Width governs reference proportions; short screens shrink artwork before copy/controls. */
export function onboardingMetrics(width: number, height: number, top: number, bottom: number) {
  const scale = Math.min(width / 900, 0.7);
  const footer = Math.max(82, 220 * scale + bottom);
  const heroHeight = Math.min(width * 1.16, Math.max(200, (height - footer - top) * 0.78));
  return { scale, footer, heroHeight, title: Math.min(38, 78 * scale), body: Math.min(21, 44 * scale),
    padding: Math.max(20, width * .066), buttonHeight: Math.max(50, 125 * scale) };
}

/** All seven updated illustrations share an 800×800 canvas. Reserve the same
 * art/copy slots on every page; shrink art first on short screens, never crop it. */
export function onboardingFeatureMetrics(width: number, height: number, top: number, bottom: number) {
  const m = onboardingMetrics(width, height, top, bottom);
  // Include the real button/dots/safe-area stack, not just its minimum height.
  const footer = Math.max(m.footer, 10 + Math.max(50, width * 125 / 900) + ONBOARDING_PROGRESS_GAP + ONBOARDING_PROGRESS_HEIGHT + Math.max(18, bottom + 12));
  const contentHeight = height - footer;
  // Inter ExtraBold's updated longest title is ~11.20 em. Use one size for all
  // titles rather than letting each page independently shrink its text.
  const title = Math.min(m.title, (width - 2 * m.padding) / 11.3);
  const copyGap = width * .045;
  const copyHeight = title * 1.2 + copyGap + m.body * 1.35 * 3 + 24;
  const artTop = Math.max(top, height * .115);
  const artCopyGap = width * .145;
  const titleTop = Math.max(artTop + artCopyGap, Math.min(height * .61, contentHeight - copyHeight));
  const artHeight = Math.max(0, Math.min(width * .92, titleTop - artTop - artCopyGap));
  return { artTop, artHeight, artWidth: artHeight, titleTop, title, copyGap, footer };
}

/** Welcome has its own reference composition; profile forms keep their layout. */
export function onboardingWelcomeMetrics(width: number, height: number, top: number, footer: number) {
  const artWidth = Math.min(width, 600);
  // The 900×1950 reference places 595px of visible lettering below a 173px icon.
  const wordmarkWidth = artWidth * (595 / 900) * (2048 / 1895);
  return {
    top: Math.max(top, Math.min(height * (688 / 1950), height - footer - artWidth * .54)),
    logoSize: artWidth * (173 / 900),
    logoGap: artWidth * (49 / 900),
    wordmarkWidth,
    wordmarkHeight: wordmarkWidth * 682 / 2048,
    wordmarkCropTop: wordmarkWidth * 156 / 2048,
    wordmarkCropHeight: wordmarkWidth * 258 / 2048,
    taglineSize: artWidth * (35 / 900),
    taglineGap: artWidth * (46 / 900),
  };
}

export function onboardingProfileHeader(width: number, inset: number) {
  return { top: inset + width * .22, title: Math.min(31, width * 64 / 900),
    body: Math.max(16, width * 36 / 900), gap: width * .07 };
}
