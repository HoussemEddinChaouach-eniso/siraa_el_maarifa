import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Line, Path, Rect } from 'react-native-svg';
import { MAP_NODES, areAdjacent, isSeaLink, nodeById } from '../engine/map';
import type { Faction, Territory } from '../engine/types';
import { T } from './components';
import { Shield, Tower } from './icons';
import { BOX_H, BOX_W, LABEL, PAD, PATHS } from './mapPaths';
import { C, FACTION, PHYSICAL_LEFT, PHYSICAL_RIGHT } from './theme';
import { useMotion } from './useMotion';

const ROUTES = MAP_NODES.flatMap((n) => n.neighbors.filter((m) => m > n.id).map((m) => [n.id, m] as const));

/** The camera is automatic: the whole map at rest, a close-up on the land under attack, then back out. No manual zoom. */
export const ZOOM_IN_MS = 560;
export const ZOOM_OUT_MS = 520;
/** The question opens once the camera has arrived. */
export const SHEET_DELAY_MS = ZOOM_IN_MS + 140;
/** After a duel the map holds on the target a moment, so the verdict is read before the camera leaves. */
const HOLD_MS = 120;
const FADE_MS = 720;
/** Close-up factor: "a bit", the target and its neighbours fill the frame. */
const ZOOM = 1.8;
/** The target sits this far down the frame, which keeps it above the question sheet. */
const AIM = 0.3;
/** The map is drawn at this multiple of its on-screen size and shrunk back at rest, so the close-up stays sharp. */
const ZK = 2;
const NATIVE = Platform.OS !== 'web';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface Tone {
  fill: string;
  stroke: string;
}
/** Colors a territory is drawn in while a conquest is fading in. `flash` is a white glint over it. */
interface Paint extends Tone {
  flash: number;
}

const toneOf = (f: Faction | null): Tone => (f ? { fill: FACTION[f].color, stroke: FACTION[f].dark } : { fill: C.land, stroke: C.landLine });

const rgb = (hex: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{6})/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: string, b: string, p: number) => {
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return b;
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * p));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

interface Layer {
  territories: Territory[];
  paint?: Record<number, Paint>;
  choices: number[];
  highlight: number | null;
  from: number[];
  scale: number;
  onPick: (id: number) => void;
}

/** The whole world: sea, land and routes. Redrawn only when the game changes. */
const Land = memo(function Land({ territories, paint, choices, highlight, from, scale, onPick }: Layer) {
  const open = new Set(choices);
  return (
    <Svg width={BOX_W * scale} height={BOX_H * scale} viewBox={`0 0 ${BOX_W} ${BOX_H}`}>
      <Rect x="0" y="0" width={BOX_W} height={BOX_H} fill={C.sea} />
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <Line key={`h${i}`} x1="0" x2={BOX_W} y1={(BOX_H / 7) * i} y2={(BOX_H / 7) * i} stroke={C.white} strokeWidth="1" opacity="0.28" />
      ))}
      {Array.from({ length: 11 }, (_, i) => (
        <Line key={`v${i}`} y1="0" y2={BOX_H} x1={(BOX_W / 12) * (i + 1)} x2={(BOX_W / 12) * (i + 1)} stroke={C.white} strokeWidth="1" opacity="0.28" />
      ))}
      <G transform={`translate(${PAD} ${PAD})`}>
        {territories.map((t) => {
          const tone = paint?.[t.node_id] ?? toneOf(t.owner_faction);
          const flash = paint?.[t.node_id]?.flash ?? 0;
          const dim = open.size > 0 && !open.has(t.node_id);
          return (
            <G key={t.node_id}>
              {open.has(t.node_id) && <Path d={PATHS[t.node_id - 1]} fill="none" stroke={C.navy} strokeWidth="14" strokeLinejoin="round" />}
              {highlight === t.node_id && <Path d={PATHS[t.node_id - 1]} fill="none" stroke={C.navy} strokeWidth="16" strokeLinejoin="round" />}
              <Path
                d={PATHS[t.node_id - 1]}
                fill={tone.fill}
                stroke={tone.stroke}
                strokeWidth="4"
                strokeLinejoin="round"
                opacity={dim ? 0.78 : 1}
                onPress={open.has(t.node_id) ? () => onPick(t.node_id) : undefined}
              />
              {flash > 0.01 && <Path d={PATHS[t.node_id - 1]} fill={C.white} opacity={flash} pointerEvents="none" />}
              {open.has(t.node_id) && <Path d={PATHS[t.node_id - 1]} fill="none" stroke={C.accent} strokeWidth="8" strokeLinejoin="round" />}
              {highlight === t.node_id && <Path d={PATHS[t.node_id - 1]} fill="none" stroke={C.white} strokeWidth="8" strokeLinejoin="round" strokeDasharray="18 10" />}
            </G>
          );
        })}
      </G>
      {ROUTES.map(([a, b]) => {
        const hot = (from.includes(a) && open.has(b)) || (from.includes(b) && open.has(a));
        const sea = isSeaLink(a, b);
        if (!hot && !sea) return null;
        const [ax, ay] = LABEL[a - 1];
        const [bx, by] = LABEL[b - 1];
        const stroke = hot ? C.navy : C.white;
        const props = { stroke, strokeWidth: hot ? 8 : 5, strokeDasharray: hot ? '18 12' : '3 12', strokeLinecap: 'round' as const, opacity: hot ? 1 : 0.9 };
        // Canada (far west) and Siberia (far east) meet across the date line: draw it off both edges.
        if (a === 1 && b === 12) {
          return (
            <G key={`${a}-${b}`}>
              <Line x1={ax} y1={ay} x2={0} y2={ay - 40} {...props} />
              <Line x1={bx} y1={by} x2={BOX_W} y2={ay - 40} {...props} />
            </G>
          );
        }
        return <Line key={`${a}-${b}`} x1={ax} y1={ay} x2={bx} y2={by} {...props} />;
      })}
    </Svg>
  );
});

/** A ring that keeps rippling out of the land under attack, so it is clear what was picked. */
function Pulse({ size, motion }: { size: number; motion: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion) return;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [motion, v]);
  const ring = size + 10 * ZK;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -5 * ZK,
        [PHYSICAL_LEFT]: -5 * ZK,
        width: ring,
        height: ring,
        borderRadius: ring / 2,
        borderWidth: 3 * ZK,
        borderColor: C.white,
        opacity: motion ? v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1,
        transform: [{ scale: motion ? v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 2] }) : 1 }],
      }}
    />
  );
}

/** Markers only where they carry news: castles, shields, and the lands you can pick or are under attack. */
function Marker({ t, scale, many, tappable, target, motion, castle, onSelect }: { t: Territory; scale: number; many: boolean; tappable: boolean; target: boolean; motion: boolean; castle: boolean; onSelect: (id: number) => void }) {
  const owner = t.owner_faction ? FACTION[t.owner_faction] : null;
  if (!t.is_castle && !tappable && !t.fortified && !target) return null;
  const [x, y] = LABEL[t.node_id - 1];
  const name = nodeById(t.node_id).name_ar;
  // Markers shrink with the board so that Europe, Africa and Asia do not pile up on a small phone.
  // Everything here is drawn ZK times larger: the map layer is shown at 1/ZK until the camera zooms in.
  const k = Math.min(1.15, Math.max(0.72, scale / ZK / 0.45)) * ZK;
  const size = Math.round((t.is_castle ? 42 : tappable ? 36 : target ? 30 : 22) * k);
  const showName = target || t.is_castle || (tappable && !many);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: y * scale - size / 2, [PHYSICAL_LEFT]: x * scale - size / 2, width: size, height: size }}>
      {target && <Pulse size={size} motion={motion} />}
      <Pressable
        testID={`node-${t.node_id}`}
        accessibilityRole="button"
        accessibilityLabel={`${name}، ${owner ? owner.name : 'محايدة'}، ${t.points} نقطة`}
        accessibilityState={{ disabled: !tappable }}
        disabled={!tappable}
        hitSlop={tappable ? 6 * ZK : 0}
        onPress={() => onSelect(t.node_id)}
        style={[
          s.marker,
          { borderRadius: t.is_castle ? 10 * ZK : size / 2, borderWidth: 2 * ZK },
          t.is_castle && { backgroundColor: owner ? owner.dark : C.navy },
          !t.is_castle && { backgroundColor: tappable ? C.accent : C.white },
          tappable && { borderColor: C.navy, borderWidth: 3 * ZK },
          target && !t.is_castle && { backgroundColor: C.accent, borderWidth: 3 * ZK },
        ]}
      >
        {t.is_castle ? (
          <>
            <Tower size={Math.round(20 * k)} color={C.white} />
            <View style={{ flexDirection: 'row', gap: 2 * ZK, marginTop: ZK }}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={[s.pip, { width: 6 * ZK, height: 4 * ZK, borderRadius: ZK }, i < t.tower_hp && { backgroundColor: C.white }]} />
              ))}
            </View>
          </>
        ) : tappable && castle ? (
          <Tower size={Math.round(18 * k)} color={C.navy} />
        ) : tappable ? (
          <T size={(t.points >= 1000 ? 10 : 12) * ZK} weight="heavy" center style={{ lineHeight: 15 * ZK }}>{t.points}</T>
        ) : t.fortified ? (
          <Shield size={Math.round(14 * k)} color={C.navy} />
        ) : null}
      </Pressable>
      {t.fortified && (t.is_castle || tappable) && (
        <View pointerEvents="none" style={[s.shield, { [PHYSICAL_RIGHT]: -8 * ZK, top: -8 * ZK, width: 18 * ZK, height: 18 * ZK, borderRadius: 9 * ZK, borderWidth: 1.5 * ZK }]}>
          <Shield size={14 * ZK} color={C.navy} />
        </View>
      )}
      {showName && (
        <View pointerEvents="none" style={{ position: 'absolute', top: size + ZK, [PHYSICAL_LEFT]: size / 2 - 60 * ZK, width: 120 * ZK, alignItems: 'center' }}>
          <View style={[s.label, { borderRadius: 8 * ZK, paddingHorizontal: 5 * ZK, borderWidth: 1.5 * ZK }, (tappable || target) && { backgroundColor: C.accent }]}>
            <T size={10 * ZK} weight="heavy" color={C.navy} center numberOfLines={1} style={{ lineHeight: 14 * ZK }}>{name}</T>
          </View>
        </View>
      )}
    </View>
  );
}

/** Where the content layer must sit, and how large, to hold `node` near the top of a w x h frame. */
function aim(w: number, h: number, node: number) {
  const [lx, ly] = LABEL[node - 1];
  const s = ZOOM / ZK;
  const dx = (lx / BOX_W - 0.5) * w * ZK;
  const dy = (ly / BOX_H - 0.5) * h * ZK;
  const maxX = (w * ZK * s - w) / 2;
  const maxY = (h * ZK * s - h) / 2;
  return { x: clamp(-dx * s, -maxX, maxX), y: clamp(h * (AIM - 0.5) - dy * s, -maxY, maxY), s };
}

/**
 * The map camera. At rest the whole world is in view. While a land is under attack it eases in on it,
 * and a moment after the duel it eases back out. `settle()` says how long until the map is whole again.
 */
function useCamera(w: number, h: number, target: number | null, motion: boolean) {
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  const z = useRef(new Animated.Value(1 / ZK)).current;
  const zoomed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!w || !h) return;
    const go = (tx: number, ty: number, ts: number, ms: number) => {
      if (!motion || ms === 0) {
        x.setValue(tx);
        y.setValue(ty);
        z.setValue(ts);
        return;
      }
      const cfg = { duration: ms, easing: Easing.inOut(Easing.cubic), useNativeDriver: NATIVE };
      Animated.parallel([Animated.timing(x, { toValue: tx, ...cfg }), Animated.timing(y, { toValue: ty, ...cfg }), Animated.timing(z, { toValue: ts, ...cfg })]).start();
    };
    if (target !== null) {
      zoomed.current = true;
      const a = aim(w, h, target);
      go(a.x, a.y, a.s, ZOOM_IN_MS);
    } else if (zoomed.current) {
      timer.current = setTimeout(() => {
        zoomed.current = false;
        go(0, 0, 1 / ZK, ZOOM_OUT_MS);
      }, motion ? HOLD_MS : 0);
    }
    return () => clearTimeout(timer.current);
  }, [w, h, target, motion, x, y, z]);

  const settle = useCallback(() => (zoomed.current ? (motion ? HOLD_MS + ZOOM_OUT_MS + 60 : 0) : 0), [motion]);
  return { x, y, z, settle };
}

const sameOwner = (a: Territory | undefined, b: Territory) => (a?.owner_faction ?? null) === (b.owner_faction ?? null);

/**
 * The picture the player sees. It follows the game, except that while a land is under attack it holds still, so the
 * duel's verdict is not given away on the map. When the camera has left, lands that changed hands fade into the
 * winner's color with a white glint.
 */
function useShown(territories: Territory[], holding: boolean, wait: () => number, motion: boolean) {
  const [shown, setShown] = useState(territories);
  const [fade, setFade] = useState<{ nodes: number[]; from: Record<number, Tone>; p: number } | null>(null);
  const [bump, setBump] = useState(0);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const latest = useRef(territories);
  latest.current = territories;
  const busy = useRef(false);
  const timers = useRef<{ wait?: ReturnType<typeof setTimeout>; tick?: ReturnType<typeof setInterval> }>({});

  useEffect(
    () => () => {
      clearTimeout(timers.current.wait);
      clearInterval(timers.current.tick);
    },
    [],
  );

  useEffect(() => {
    if (holding || busy.current) return;
    const prev = shownRef.current;
    const next = latest.current;
    if (prev === next) return;
    if (next.every((t) => sameOwner(prev[t.node_id - 1], t))) {
      setShown(next);
      return;
    }
    busy.current = true;
    timers.current.wait = setTimeout(() => {
      const now = latest.current;
      const before = shownRef.current;
      const changed = now.filter((t) => !sameOwner(before[t.node_id - 1], t)).map((t) => t.node_id);
      setShown(now);
      if (!motion || changed.length === 0) {
        busy.current = false;
        setBump((b) => b + 1);
        return;
      }
      const from: Record<number, Tone> = {};
      for (const id of changed) from[id] = toneOf(before[id - 1].owner_faction);
      const t0 = Date.now();
      setFade({ nodes: changed, from, p: 0 });
      timers.current.tick = setInterval(() => {
        const p = Math.min(1, (Date.now() - t0) / FADE_MS);
        if (p >= 1) {
          clearInterval(timers.current.tick);
          setFade(null);
          busy.current = false;
          setBump((b) => b + 1);
        } else setFade({ nodes: changed, from, p });
      }, 33);
    }, wait());
  }, [territories, holding, bump, motion, wait]);

  const paint = useMemo(() => {
    if (!fade) return undefined;
    const e = fade.p * fade.p * (3 - 2 * fade.p);
    const out: Record<number, Paint> = {};
    for (const id of fade.nodes) {
      const to = toneOf(shown[id - 1].owner_faction);
      out[id] = { fill: mix(fade.from[id].fill, to.fill, e), stroke: mix(fade.from[id].stroke, to.stroke, e), flash: Math.sin(Math.PI * fade.p) * 0.7 };
    }
    return out;
  }, [fade, shown]);

  return { shown, paint };
}

/**
 * The whole world map, fitted to the width it is given. It has no zoom or pan of its own: when a land is attacked the
 * camera moves in by itself and, once the duel is over, back out. Tap a lit land (or its marker) to pick it.
 */
export function MapBoard({
  territories, choices, highlight, from, castle = false, onSelect,
}: {
  territories: Territory[];
  /** Nodes the player may tap now. */
  choices: number[];
  /** Node under attack. */
  highlight: number | null;
  /** Draw attack routes from these nodes to the choices. */
  from: number[];
  /** The choices are castle sites: their markers show a tower instead of the land's points. */
  castle?: boolean;
  onSelect: (id: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const fit = width / BOX_W;
  const height = BOX_H * fit;
  const motion = useMotion();
  const latest = useRef(onSelect);
  latest.current = onSelect;
  const pick = useCallback((id: number) => latest.current(id), []);
  const open = useMemo(() => new Set(choices), [choices]);

  const camera = useCamera(width, height, highlight, motion);
  const { shown, paint } = useShown(territories, highlight !== null, camera.settle, motion);

  return (
    <View style={s.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {fit > 0 && (
        <View style={[s.frame, { width, height }]}>
          <Animated.View
            style={{
              position: 'absolute',
              top: (-(ZK - 1) * height) / 2,
              [PHYSICAL_LEFT]: (-(ZK - 1) * width) / 2,
              width: width * ZK,
              height: height * ZK,
              transform: [{ translateX: camera.x }, { translateY: camera.y }, { scale: camera.z }],
            }}
          >
            <Land territories={shown} paint={paint} choices={choices} highlight={highlight} from={from} scale={fit * ZK} onPick={pick} />
            {shown.map((t) => (
              <Marker key={t.node_id} t={t} scale={fit * ZK} many={choices.length > 5} tappable={open.has(t.node_id)} target={highlight === t.node_id} motion={motion} castle={castle} onSelect={pick} />
            ))}
          </Animated.View>
          <View pointerEvents="none" style={s.rim} />
        </View>
      )}
    </View>
  );
}

/** Which of your nodes border the current choices, for drawing attack routes. */
export const borderingOwned = (mine: number[], choices: number[]) => mine.filter((m) => choices.some((c) => areAdjacent(m, c)));

const s = StyleSheet.create({
  wrap: { width: '100%' },
  frame: { backgroundColor: C.sea, overflow: 'hidden', borderRadius: 22 },
  rim: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: 22, borderWidth: 2.5, borderBottomWidth: 5, borderColor: C.line },
  marker: { flex: 1, alignItems: 'center', justifyContent: 'center', borderColor: C.navy },
  pip: { backgroundColor: '#FFFFFF44' },
  shield: { position: 'absolute', backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', borderColor: C.navy },
  label: { backgroundColor: '#FFFFFFE6', borderColor: C.navy },
});
