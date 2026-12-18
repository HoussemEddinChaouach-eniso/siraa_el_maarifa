import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { C } from './theme';

type P = { size?: number; color?: string };

const base = (size: number) => ({ width: size, height: size, viewBox: '0 0 24 24' });
const line = (color: string) => ({ stroke: color, strokeWidth: 2.2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });

export const Tower = ({ size = 16, color = C.navy, lit = true }: P & { lit?: boolean }) => (
  <Svg {...base(size)}>
    <Path d="M6 22V9H4V2h3v3h3V2h4v3h3V2h3v7h-2v13z" fill={lit ? color : 'none'} stroke={color} strokeWidth={1.8} opacity={lit ? 1 : 0.35} strokeLinejoin="round" />
    <Path d="M10 22v-5a2 2 0 0 1 4 0v5" fill={C.white} opacity={lit ? 0.85 : 0} />
  </Svg>
);

export const Shield = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M12 2l8 3v7c0 5-3.5 8.500-8 10-4.500-1.500-8-5-8-10V5z" {...line(color)} />
    <Path d="M8.500 12l2.500 2.500 4.500-5" {...line(color)} />
  </Svg>
);

export const Target = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Circle cx="12" cy="12" r="8" {...line(color)} />
    <Circle cx="12" cy="12" r="2.5" fill={color} />
    <Path d="M12 1v5M12 18v5M1 12h5M18 12h5" {...line(color)} />
  </Svg>
);

export const Hourglass = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M6 2h12M6 22h12M7 2c0 6 5 6 5 10s-5 4-5 10M17 2c0 6-5 6-5 10s5 4 5 10" {...line(color)} />
  </Svg>
);

export const Crowd = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Rect x="3" y="12" width="4" height="9" rx="1" fill={color} />
    <Rect x="10" y="4" width="4" height="17" rx="1" fill={color} />
    <Rect x="17" y="9" width="4" height="12" rx="1" fill={color} />
  </Svg>
);

/** Two answers crossed out: the "delete wrong answers" skill. */
export const Halve = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Rect x="3" y="4" width="18" height="6" rx="2" {...line(color)} />
    <Rect x="3" y="14" width="18" height="6" rx="2" {...line(color)} />
    <Path d="M8 7h8M8 17h8" {...line(color)} />
    <Path d="M5 21L19 3" stroke={C.bad} strokeWidth={2.6} strokeLinecap="round" />
  </Svg>
);

export const Crown = ({ size = 24, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M3 18L2 6l6 5 4-8 4 8 6-5-1 12zM4 21h16" {...line(color)} />
  </Svg>
);

export const Flame = ({ size = 24, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M12 2c1 5 7 7 7 13a7 7 0 0 1-14 0c0-3 1.500-5 3.500-7 0 2 1 3 2 3 1.500-2 1-6 1.500-9z" {...line(color)} />
  </Svg>
);

export const Burst = ({ size = 24, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M12 2l2 6 6-3-3 6 6 2-6 2 3 6-6-3-2 6-2-6-6 3 3-6-6-2 6-2-3-6 6 3z" {...line(color)} />
  </Svg>
);

export const Swords = ({ size = 24, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M4 3l13 13M20 3L7 16M14 19l5-5M5 14l5 5M18 18l3 3M6 18l-3 3" {...line(color)} />
  </Svg>
);

export const Gem = ({ size = 24, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M6 3h12l4 6-10 12L2 9zM2 9h20M9 9l3 12 3-12-3-6z" {...line(color)} />
  </Svg>
);

export const Chest = ({ size = 40, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M3 10V8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v2zM3 10h18v10H3z" {...line(color)} />
    <Rect x="10" y="9" width="4" height="5" rx="1" fill={color} />
  </Svg>
);

export const Chevron = ({ size = 22, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M9 5l7 7-7 7" {...line(color)} />
  </Svg>
);

export const Coin = ({ size = 20 }: P) => (
  <Svg {...base(size)}>
    <Circle cx="12" cy="12" r="10" fill={C.accent} stroke={C.navy} strokeWidth={2} />
    <Circle cx="12" cy="12" r="6" fill="none" stroke={C.accentDeep} strokeWidth={1.6} />
    <Path d="M12 8.500v7M9.500 10.500h4a1.500 1.500 0 0 1 0 3h-3" stroke={C.navy} strokeWidth={1.6} strokeLinecap="round" fill="none" />
  </Svg>
);

export const Bag = ({ size = 24, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2" {...line(color)} />
  </Svg>
);

export const Link = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" {...line(color)} />
  </Svg>
);

export const Share = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Circle cx="6" cy="12" r="2.500" {...line(color)} />
    <Circle cx="18" cy="6" r="2.500" {...line(color)} />
    <Circle cx="18" cy="18" r="2.500" {...line(color)} />
    <Path d="M8.200 10.800l7.600-3.600M8.200 13.200l7.600 3.600" {...line(color)} />
  </Svg>
);

export const Copy = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Rect x="8" y="8" width="12" height="13" rx="2" {...line(color)} />
    <Path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3" {...line(color)} />
  </Svg>
);

export const Plus = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M12 5v14M5 12h14" {...line(color)} />
  </Svg>
);

export const Minus = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M5 12h14" {...line(color)} />
  </Svg>
);

/** Fit the whole world on screen. */
export const Fit = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" {...line(color)} />
  </Svg>
);

export const Person = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Circle cx="12" cy="8" r="4" {...line(color)} />
    <Path d="M4 21c0-4 3.500-7 8-7s8 3 8 7" {...line(color)} />
  </Svg>
);

export const Bot = ({ size = 20, color = C.navy }: P) => (
  <Svg {...base(size)}>
    <Rect x="4" y="8" width="16" height="12" rx="3" {...line(color)} />
    <Path d="M12 8V4M9 14h.01M15 14h.01" {...line(color)} />
  </Svg>
);
