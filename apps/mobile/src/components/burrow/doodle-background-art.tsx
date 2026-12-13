import { memo } from 'react';
import type { DoodleBackground } from './doodle-backgrounds';
import { Image } from './burrow-image';

// Rasterized from the same centered artwork used for the saved JPEG.
const art = {
  pink: {
    board: require('../../../assets/burrow-webp/doodle-backgrounds/pink.webp'),
    thumbnail: require('../../../assets/burrow-webp/doodle-backgrounds/pink-thumb.webp'),
  },
  violet: {
    board: require('../../../assets/burrow-webp/doodle-backgrounds/violet.webp'),
    thumbnail: require('../../../assets/burrow-webp/doodle-backgrounds/violet-thumb.webp'),
  },
  glow: {
    board: require('../../../assets/burrow-webp/doodle-backgrounds/glow.webp'),
    thumbnail: require('../../../assets/burrow-webp/doodle-backgrounds/glow-thumb.webp'),
  },
  rainbow: {
    board: require('../../../assets/burrow-webp/doodle-backgrounds/rainbow.webp'),
    thumbnail: require('../../../assets/burrow-webp/doodle-backgrounds/rainbow-thumb.webp'),
  },
} satisfies Record<DoodleBackground, { board: number; thumbnail: number }>;

export const DoodleBackgroundArt = memo(function DoodleBackgroundArt({ id, width, height, thumbnail = false }: {
  id: DoodleBackground; width: number; height: number; thumbnail?: boolean;
}) {
  return <Image source={thumbnail ? art[id].thumbnail : art[id].board} contentFit="cover"
    contentPosition="center" transition={0} pointerEvents="none"
    style={{ position: 'absolute', top: 0, left: 0, width, height }}/>;
});
