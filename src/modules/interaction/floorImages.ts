// Fixed daytime previews, in the same order as villaFloors.levels.
// Top views cover x=[-8,8], z=[-6.6,9.4] to register with VillaPlan labels.
import first from './maps/floor-1-top.webp';
import firstSide from './maps/floor-1-side.webp';
import second from './maps/floor-2-top.webp';
import secondSide from './maps/floor-2-side.webp';
import third from './maps/floor-3-top.webp';
import thirdSide from './maps/floor-3-side.webp';
import roof from './maps/floor-roof-top.webp';
import roofSide from './maps/floor-roof-side.webp';

export const floorImages = [
  { top: first, side: firstSide },
  { top: second, side: secondSide },
  { top: third, side: thirdSide },
  { top: roof, side: roofSide },
] as const;
