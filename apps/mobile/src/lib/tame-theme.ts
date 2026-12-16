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
