import { memo } from 'react';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { BOX_H, BOX_W, PAD, PATHS } from './mapPaths';
import { C, FACTION } from './theme';

/** A fixed, finished-looking board for the home screen: the world split between four colours. */
const OWNER = [0, 1, 2, 3, 1, 0, 2, 2, 1, 3, 0, 0, 3, 3, 1, 0, 1, 2, 2, 1, 3, 0];
const PIGMENTS = [FACTION.RED, FACTION.GREEN, FACTION.BLUE, FACTION.YELLOW];

export const Hero = memo(function Hero({ height }: { height: number }) {
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${BOX_W} ${BOX_H}`} preserveAspectRatio="xMidYMid slice">
      <Rect x="0" y="0" width={BOX_W} height={BOX_H} fill={C.sea} />
      <G transform={`translate(${PAD} ${PAD})`}>
        {PATHS.map((d, i) => (
          <Path key={i} d={d} fill={PIGMENTS[OWNER[i]].color} stroke={PIGMENTS[OWNER[i]].dark} strokeWidth="3" strokeLinejoin="round" />
        ))}
      </G>
    </Svg>
  );
});
