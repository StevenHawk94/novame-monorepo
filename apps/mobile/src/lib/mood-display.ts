import type {Emotion} from './emotion-palettes';

export const moodPageBackground = '#421c35';
export const moodWarmWhite = '#FFF3E7';

const overrides: Partial<Record<Emotion['name'], string>> = {
  Anxious: '#A978A3',
  Grumpy: '#AA8B79',
  Angry: '#D06876',
  Confident: '#7375F5',
  Frustrated: '#B98479',
  Stressed: '#C48191',
};

export function moodDisplayColor(mood: Emotion) {
  return overrides[mood.name] ?? mood.liquid[0];
}

export function mixHex(a: string, b: string, weightB: number) {
  return '#' + [1, 3, 5].map(i => {
    const value = parseInt(a.slice(i, i + 2), 16) * (1 - weightB)
      + parseInt(b.slice(i, i + 2), 16) * weightB;
    return Math.round(value).toString(16).padStart(2, '0');
  }).join('');
}

export function moodTimeColor(mood?: Emotion) {
  return mixHex(mood ? moodDisplayColor(mood) : '#A69CA4', moodWarmWhite, 0.6);
}
