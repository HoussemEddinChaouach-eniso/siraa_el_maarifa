/** The world in 22 territories. Shapes live in src/data/worldShapes.ts; this file is the graph. */
export interface MapNode {
  id: number;
  code: string;
  name_ar: string;
  name_en: string;
  /** Every territory you can attack from here, by land border or short sea crossing. */
  neighbors: number[];
}

export const MAP_ID = 'world_22';

/** Neighbour pairs that are separated by water. Drawn as dotted routes. */
export const SEA_LINKS: readonly (readonly [number, number])[] = [
  [1, 4], [1, 12], [4, 8], [4, 9], [6, 14], [8, 13], [15, 17], [20, 22], [21, 22],
];

const LINKS: readonly (readonly [number, number])[] = [
  [1, 2], [2, 3], [3, 5], [5, 6], [5, 7], [6, 7],
  [8, 9], [8, 10], [9, 10], [9, 11], [10, 11], [10, 17], [11, 12], [11, 17], [11, 18], [12, 18], [12, 20],
  [13, 14], [13, 15], [13, 17], [14, 15], [14, 16], [15, 16],
  [17, 18], [17, 19], [18, 19], [18, 20], [19, 20], [19, 21], [20, 21],
  ...SEA_LINKS,
];

const NAMES: [string, string, string][] = [
  ['CANADA', 'كندا وألاسكا', 'Canada & Alaska'],
  ['USA', 'الولايات المتحدة', 'United States'],
  ['CENTRAL_AM', 'المكسيك والكاريبي', 'Mexico & Caribbean'],
  ['GREENLAND', 'غرينلاند وآيسلندا', 'Greenland & Iceland'],
  ['SA_NORTH', 'شمال أمريكا الجنوبية', 'Northern South America'],
  ['BRAZIL', 'البرازيل', 'Brazil'],
  ['SA_SOUTH', 'الأرجنتين وتشيلي', 'Argentina & Chile'],
  ['EU_WEST', 'غرب أوروبا', 'Western Europe'],
  ['NORDIC', 'الشمال الأوروبي', 'Nordic countries'],
  ['EU_EAST', 'شرق أوروبا', 'Eastern Europe'],
  ['RUSSIA', 'روسيا الأوروبية', 'European Russia'],
  ['SIBERIA', 'سيبيريا', 'Siberia'],
  ['AF_NORTH', 'شمال أفريقيا', 'North Africa'],
  ['AF_WEST', 'غرب ووسط أفريقيا', 'West & Central Africa'],
  ['AF_EAST', 'شرق أفريقيا', 'East Africa'],
  ['AF_SOUTH', 'جنوب أفريقيا', 'Southern Africa'],
  ['MIDEAST', 'الشرق الأوسط', 'Middle East'],
  ['AS_CENTRAL', 'آسيا الوسطى', 'Central Asia'],
  ['AS_SOUTH', 'جنوب آسيا', 'South Asia'],
  ['AS_EAST', 'شرق آسيا', 'East Asia'],
  ['AS_SE', 'جنوب شرق آسيا', 'Southeast Asia'],
  ['OCEANIA', 'أوقيانوسيا', 'Oceania'],
];

export const MAP_NODES: readonly MapNode[] = NAMES.map(([code, name_ar, name_en], i) => ({
  id: i + 1,
  code,
  name_ar,
  name_en,
  neighbors: LINKS.flatMap(([a, b]) => (a === i + 1 ? [b] : b === i + 1 ? [a] : [])).sort((x, y) => x - y),
}));

export const nodeById = (id: number): MapNode => MAP_NODES[id - 1];
export const areAdjacent = (a: number, b: number): boolean => nodeById(a).neighbors.includes(b);
export const isSeaLink = (a: number, b: number): boolean => SEA_LINKS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Fewest hops between two territories. */
export function distance(a: number, b: number): number {
  if (a === b) return 0;
  const seen = new Set([a]);
  let ring = [a];
  for (let d = 1; ring.length; d++) {
    const next: number[] = [];
    for (const id of ring) {
      for (const m of nodeById(id).neighbors) {
        if (m === b) return d;
        if (!seen.has(m)) {
          seen.add(m);
          next.push(m);
        }
      }
    }
    ring = next;
  }
  return Infinity;
}
