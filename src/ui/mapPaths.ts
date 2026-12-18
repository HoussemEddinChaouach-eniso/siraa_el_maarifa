import { MAP_H, MAP_W, SHAPES } from '../data/worldShapes';

/** Sea margin around the land, in map units. */
export const PAD = 24;
export const BOX_W = MAP_W + PAD * 2;
export const BOX_H = MAP_H + PAD * 2;

/** One SVG path per territory, in map units (before the PAD shift). */
export const PATHS: string[] = SHAPES.map((s) =>
  s.rings
    .map((r) => {
      let d = '';
      for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${r[i]} ${r[i + 1]}`;
      return `${d}Z`;
    })
    .join(''),
);

/** Where each territory's marker sits, in map units including the PAD shift. */
export const LABEL: [number, number][] = SHAPES.map((s) => [s.label[0] + PAD, s.label[1] + PAD]);
