import {FillType,Skia} from '@shopify/react-native-skia';
import type {GiftFrame} from './surprise-studio-frame';

import openings from './studio-frame-openings.json';

export function frameAperture(frame:GiftFrame){
  const path=Skia.Path.MakeFromSVGString(openings[frame.id]);
  if(!path)throw Error('invalid_studio_aperture');
  path.setFillType(FillType.EvenOdd);
  return path;
}
