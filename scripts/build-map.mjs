/**
 * Builds src/data/worldShapes.ts: 22 playable territories cut from Natural Earth country shapes
 * (public domain, via the world-atlas package). Run: npm run build:map
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import polygonClipping from 'polygon-clipping';
import { feature, merge } from 'topojson-client';

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/countries-110m.json'), 'utf8'));

/** Order defines the node id (index + 1) and must match src/engine/map.ts. */
const GROUPS = [
  ['Canada'],
  ['United States of America'],
  ['Mexico', 'Guatemala', 'Belize', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama', 'Cuba', 'Haiti', 'Dominican Rep.', 'Jamaica', 'Bahamas', 'Puerto Rico'],
  ['Greenland', 'Iceland'],
  ['Colombia', 'Venezuela', 'Guyana', 'Suriname', 'Ecuador', 'Peru', 'Bolivia', 'Trinidad and Tobago'],
  ['Brazil'],
  ['Argentina', 'Chile', 'Uruguay', 'Paraguay', 'Falkland Is.'],
  ['United Kingdom', 'Ireland', 'France', 'Spain', 'Portugal', 'Belgium', 'Netherlands', 'Luxembourg', 'Germany', 'Switzerland', 'Austria', 'Italy'],
  ['Norway', 'Sweden', 'Finland', 'Denmark'],
  ['Poland', 'Czechia', 'Slovakia', 'Hungary', 'Romania', 'Bulgaria', 'Moldova', 'Ukraine', 'Belarus', 'Lithuania', 'Latvia', 'Estonia', 'Slovenia', 'Croatia', 'Bosnia and Herz.', 'Serbia', 'Montenegro', 'Kosovo', 'Albania', 'Macedonia', 'Greece'],
  ['Russia'], // west of the Urals
  [], // Siberia, cut from Russia below
  ['Morocco', 'W. Sahara', 'Algeria', 'Tunisia', 'Libya', 'Egypt'],
  ['Mauritania', 'Mali', 'Niger', 'Chad', 'Nigeria', 'Senegal', 'Gambia', 'Guinea-Bissau', 'Guinea', 'Sierra Leone', 'Liberia', "Côte d'Ivoire", 'Ghana', 'Togo', 'Benin', 'Burkina Faso', 'Cameroon', 'Eq. Guinea', 'Gabon', 'Congo', 'Central African Rep.'],
  ['Sudan', 'S. Sudan', 'Ethiopia', 'Eritrea', 'Djibouti', 'Somalia', 'Somaliland', 'Kenya', 'Uganda', 'Rwanda', 'Burundi', 'Tanzania'],
  ['Dem. Rep. Congo', 'Angola', 'Zambia', 'Malawi', 'Mozambique', 'Zimbabwe', 'Botswana', 'Namibia', 'South Africa', 'Lesotho', 'eSwatini', 'Madagascar'],
  ['Turkey', 'Syria', 'Lebanon', 'Israel', 'Palestine', 'Jordan', 'Iraq', 'Iran', 'Saudi Arabia', 'Yemen', 'Oman', 'United Arab Emirates', 'Qatar', 'Kuwait', 'Cyprus', 'N. Cyprus', 'Georgia', 'Armenia', 'Azerbaijan'],
  ['Kazakhstan', 'Uzbekistan', 'Turkmenistan', 'Kyrgyzstan', 'Tajikistan', 'Afghanistan'],
  ['India', 'Pakistan', 'Nepal', 'Bhutan', 'Bangladesh', 'Sri Lanka'],
  ['China', 'Mongolia', 'North Korea', 'South Korea', 'Japan', 'Taiwan'],
  ['Myanmar', 'Thailand', 'Laos', 'Vietnam', 'Cambodia', 'Malaysia', 'Brunei', 'Indonesia', 'Philippines', 'Timor-Leste'],
  ['Australia', 'New Zealand', 'Papua New Guinea', 'Fiji', 'Solomon Is.', 'Vanuatu', 'New Caledonia'],
];
const URALS = 62;

// Split every country into single polygons so far-off parts can move to the right territory.
const pieces = GROUPS.map(() => []);
const used = new Set();
for (const g of topo.objects.countries.geometries) {
  const name = g.properties.name;
  const home = GROUPS.findIndex((list) => list.includes(name));
  if (home < 0) continue;
  used.add(name);
  const parts = g.type === 'MultiPolygon' ? g.arcs.map((arcs) => ({ type: 'Polygon', arcs })) : [g];
  for (const part of parts) {
    const ring = feature(topo, part).geometry.coordinates[0];
    const lon = ring.reduce((a, p) => a + p[0], 0) / ring.length;
    const lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    let group = home;
    if (name === 'United States of America' && lat > 50) group = 0; // Alaska
    else if (name === 'United States of America' && lon < -140) continue; // Hawaii
    else if (name === 'France' && lon < -30) group = 4; // French Guiana
    else if (name === 'Russia' && lon > 15 && lon < 25) group = 9; // Kaliningrad
    pieces[group].push(part);
  }
}
const missing = GROUPS.flat().filter((n) => !used.has(n));
if (missing.length) throw new Error(`Unknown countries: ${missing.join(', ')}`);

/** MultiPolygon coordinates (lon, lat) per territory. */
const geo = pieces.map((p) => (p.length ? merge(topo, p).coordinates : []));

// Rings that cross the date line (Russia's far east, Fiji) arrive as two halves or as a long
// bar: bring every negative longitude of such a ring to the 180+ side.
const span = (ring) => Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0]));
const unwrap = (multi) =>
  multi
    .map((poly) => (span(poly[0]) > 180 || poly[0].every((p) => p[0] < -170) ? poly.map((ring) => ring.map(([x, y]) => [x < 0 ? x + 360 : x, y])) : poly))
    .filter((poly) => span(poly[0]) < 180);
for (let i = 0; i < geo.length; i++) geo[i] = unwrap(geo[i]);
const russia = geo[10];
const rect = (a, b) => [[[a, -90], [b, -90], [b, 90], [a, 90], [a, -90]]];
geo[10] = polygonClipping.intersection(russia, rect(-30, URALS));
geo[11] = polygonClipping.union(polygonClipping.intersection(russia, rect(URALS, 400)));

// Projection: Miller latitude, and a gentle longitude warp that gives Europe, Africa and the
// Middle East more room than the empty Pacific so they can be tapped on a phone.
const LON = [[-170, 0.55], [-130, 0.95], [-65, 0.72], [-20, 1.45], [60, 1.0], [100, 1.0], [150, 0.65], [192, 0]];
const total = LON.slice(0, -1).reduce((a, [lon, w], i) => a + (LON[i + 1][0] - lon) * w, 0);
const W = 1000;
const H = 720;
const projX = (lon) => {
  const l = Math.min(192, Math.max(-170, lon));
  let acc = 0;
  for (let i = 0; i < LON.length - 1; i++) {
    const [a, w] = LON[i];
    const b = LON[i + 1][0];
    if (l <= b) return ((acc + (l - a) * w) / total) * W;
    acc += (b - a) * w;
  }
  return W;
};
const miller = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat * Math.PI) / 180));
const TOP = miller(84);
const BOTTOM = miller(-57);
const projY = (lat) => ((TOP - miller(Math.max(-57, Math.min(84, lat)))) / (TOP - BOTTOM)) * H;

const area = (ring) => Math.abs(ring.reduce((a, p, i) => a + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0)) / 2;

function simplify(points, eps) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const d = len ? Math.abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / len : Math.hypot(x - a[0], y - a[1]);
    if (d > worst) [worst, at] = [d, i];
  }
  if (worst <= eps) return [a, b];
  return [...simplify(points.slice(0, at + 1), eps).slice(0, -1), ...simplify(points.slice(at), eps)];
}

const inside = (x, y, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

/** The interior point farthest from the coast: where the marker and name go. */
function labelPoint(ring) {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best = [(x0 + x1) / 2, (y0 + y1) / 2];
  let score = -1;
  for (let i = 1; i < 40; i++) {
    for (let j = 1; j < 40; j++) {
      const x = x0 + ((x1 - x0) * i) / 40;
      const y = y0 + ((y1 - y0) * j) / 40;
      if (!inside(x, y, ring)) continue;
      let d = Infinity;
      for (let k = 0; k < ring.length; k++) {
        const [ax, ay] = ring[k];
        const [bx, by] = ring[(k + 1) % ring.length];
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
        d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
      }
      if (d > score) [score, best] = [d, [x, y]];
    }
  }
  return best;
}

const round = (n) => Math.round(n * 10) / 10;
const shapes = geo.map((multi, i) => {
  const rings = multi
    .map((poly) => poly[0].map(([lon, lat]) => [projX(lon), projY(lat)]))
    .sort((a, b) => area(b) - area(a))
    .filter((ring, n) => n === 0 || area(ring) > 45)
    .map((ring) => {
      // A closed ring: simplify the two halves separately so the ends do not collapse.
      const open = ring.slice(0, -1);
      const half = Math.floor(open.length / 2);
      const out = [...simplify(open.slice(0, half + 1), 1.1).slice(0, -1), ...simplify([...open.slice(half), open[0]], 1.1).slice(0, -1)];
      return out.map(([x, y]) => [round(x), round(y)]);
    })
    .filter((ring) => ring.length >= 3);
  if (!rings.length) throw new Error(`Territory ${i + 1} is empty`);
  const label = labelPoint(rings[0]).map(round);
  return { label, rings: rings.map((r) => r.flat()) };
});

const out = fileURLToPath(new URL('../src/data/worldShapes.ts', import.meta.url));
writeFileSync(
  out,
  `// Generated by scripts/build-map.mjs from Natural Earth (public domain). Do not edit by hand.
export const MAP_W = ${W};
export const MAP_H = ${H};

/** One entry per node id, in order. Rings are flat [x0, y0, x1, y1, ...] lists. */
export const SHAPES: { label: [number, number]; rings: number[][] }[] = ${JSON.stringify(shapes)};
`,
);
console.log(shapes.map((s, i) => `${i + 1}: rings ${s.rings.length}, points ${s.rings.reduce((a, r) => a + r.length / 2, 0)}, label ${s.label}`).join('\n'));

if (process.env.PREVIEW_SVG) {
  const colors = ['#EF4056', '#1FA862', '#2F55D4', '#8A46D8', '#FFF1C9'];
  const body = shapes
    .map((s, i) => {
      const d = s.rings.map((r) => 'M' + r.reduce((a, v, k) => a + (k % 2 ? ` ${v} ` : v), '') + 'Z').join('');
      return `<path d="${d}" fill="${colors[(i * 3) % 5]}" stroke="#162153" stroke-width="2"/><circle cx="${s.label[0]}" cy="${s.label[1]}" r="13" fill="#fff" stroke="#162153"/><text x="${s.label[0]}" y="${s.label[1] + 5}" font-size="14" text-anchor="middle" font-family="sans-serif">${i + 1}</text>`;
    })
    .join('');
  writeFileSync(process.env.PREVIEW_SVG, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#7CCBF2"/>${body}</svg>`);
}
