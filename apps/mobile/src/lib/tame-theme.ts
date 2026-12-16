// Load the existing Nunito face only when the room opens.
export const tameBodyFont = 'WelcomeRegular';
export const tameBodyAsset = () => require('../../assets/fonts/WelcomeNunito-Regular.ttf');

// Berry Moon. Keep the panel, dock and action colors consistent across all stages.
export const berry = {
  sky: '#4b2e55',
  mid: '#935472',
  arena: '#b8617a',
  horizon: '#f59481',
  moon: '#ffdbaf',
  floor: '#ffcda9',
  dock: '#57314d',
  panel: '#492942',
  deep: '#391e37',
  gold: '#ffd295',
  edge: '#e69b69',
  love: '#ff96a6',
  text: '#fff3de',
  spark: '#ffca9b',
  ink: '#302945',
  surface: '#fff8ed',
  chatText: '#fffaf3',
} as const;

// The room already excludes the safe areas and navigation bar from available.
export function tameLayout(width: number, available: number) {
  const content = Math.min(width, 530) - 32;
  const extra = Math.max(0, Math.min(1, (available - 640) / 220));
  const columnGap = Math.round(16 + 8 * extra);
  const rowGap = available < 520 ? 11 : Math.round(17 + 13 * extra);
  const headingGap = available < 520 ? 12 : Math.round(18 + 18 * extra);
  // Allow a wrapped subtitle on narrow phones. Very short screens can scroll.
  const heading = width < 360 ? 108 : 92;
  const size = Math.floor(Math.min(
    (content - columnGap - 2) / 2,
    Math.max(116, (available - heading - headingGap - 2 * rowGap) / 3),
  ));
  return {
    size, columnGap, rowGap, headingGap,
    titleSize: Math.min(36, width * 0.075),
    hero: Math.min(content - 48, 320, available * 0.36),
    chatHeight: Math.round(Math.min(330, Math.max(152, available * 0.31))),
    stageGap: available < 590 ? 4 : Math.round(9 + 7 * extra),
    dockGap: available < 590 ? 6 : Math.round(10 + 6 * extra),
    avatar: available < 590 ? 37 : Math.round(49 + 9 * extra),
  };
}
