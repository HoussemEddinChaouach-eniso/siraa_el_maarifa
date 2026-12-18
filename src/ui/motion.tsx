import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, Dimensions, Easing, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { C, FACTION } from './theme';
import { useMotion } from './useMotion';

const NATIVE = Platform.OS !== 'web';

/** Fades into place, rising a little, the first time it appears. Plain when motion is off. */
export function Enter({ children, delay = 0, rise = 12, ms = 280, style, testID }: { children: ReactNode; delay?: number; rise?: number; ms?: number; style?: StyleProp<ViewStyle>; testID?: string }) {
  const motion = useMotion();
  const v = useRef(new Animated.Value(motion ? 0 : 1)).current;
  useEffect(() => {
    if (!motion) return;
    const a = Animated.timing(v, { toValue: 1, duration: ms, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View testID={testID} style={[style, { opacity: v }, rise ? { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] } : null]}>
      {children}
    </Animated.View>
  );
}

/** Springs up from a little smaller, for the one big thing on a screen. */
export function Pop({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const motion = useMotion();
  const v = useRef(new Animated.Value(motion ? 0 : 1)).current;
  useEffect(() => {
    if (!motion) return;
    const a = Animated.spring(v, { toValue: 1, friction: 6, tension: 90, useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
  }, [motion, v]);
  return (
    <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** A soft outline that breathes around whatever is taking its turn. */
export function Breathe({ radius, color = C.navy, on = true }: { radius: number; color?: string; on?: boolean }) {
  const motion = useMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on || !motion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(v, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, motion, v]);
  if (!on) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -5,
        bottom: -5,
        left: -5,
        right: -5,
        borderRadius: radius + 5,
        borderWidth: 3,
        borderColor: color,
        opacity: motion ? v.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }) : 1,
      }}
    />
  );
}

/** A small "+300" that floats up and away. */
export function Float({ children, tone = 'good' }: { children: ReactNode; tone?: 'good' | 'bad' }) {
  const motion = useMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion) return;
    const a = Animated.timing(v, { toValue: 1, duration: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
  }, [motion, v]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        s.float,
        { backgroundColor: tone === 'good' ? C.navy : C.bad },
        motion && { opacity: v.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [4, -22] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const PAPER = [FACTION.RED.color, FACTION.GREEN.color, FACTION.BLUE.color, FACTION.YELLOW.color, C.accent, C.white];

/** One burst of confetti over the whole screen, for a win. */
export function Confetti({ pieces = 34 }: { pieces?: number }) {
  const motion = useMotion();
  const fall = Dimensions.get('window').height + 40;
  const items = useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        left: Math.random() * 100,
        size: 7 + Math.random() * 7,
        color: PAPER[i % PAPER.length],
        delay: Math.random() * 800,
        ms: 2300 + Math.random() * 1700,
        sway: (Math.random() - 0.5) * 90,
        spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 360),
        round: Math.random() > 0.6,
        v: new Animated.Value(0),
      })),
    [pieces],
  );
  useEffect(() => {
    if (!motion) return;
    const all = items.map((p) => Animated.timing(p.v, { toValue: 1, duration: p.ms, delay: p.delay, easing: Easing.in(Easing.quad), useNativeDriver: NATIVE }));
    Animated.parallel(all).start();
    return () => all.forEach((a) => a.stop());
  }, [motion, items]);
  if (!motion) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {items.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            top: -24,
            left: `${p.left}%`,
            width: p.size,
            height: p.round ? p.size : p.size * 1.6,
            borderRadius: p.round ? p.size / 2 : 2,
            backgroundColor: p.color,
            borderWidth: 1.5,
            borderColor: C.navy,
            opacity: p.v.interpolate({ inputRange: [0, 0.9, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, fall] }) },
              { translateX: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, p.sway] }) },
              { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  float: { position: 'absolute', alignSelf: 'center', bottom: -10, borderRadius: 10, borderWidth: 2, borderColor: C.white, paddingHorizontal: 7, zIndex: 5 },
});
