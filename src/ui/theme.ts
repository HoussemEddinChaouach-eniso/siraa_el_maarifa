import { I18nManager } from 'react-native';
import type { Faction } from '../engine/types';

/**
 * Daylight atlas: a bright blue sea, flat sticker-like cards outlined in deep navy, and four
 * pigment colours for the four players. The world map is the loudest thing on every screen.
 */
export const C = {
  bg: '#DCEBFF',
  card: '#FFFFFF',
  soft: '#EEF4FF',
  navy: '#101B4F',
  ink: '#101B4F',
  muted: '#5B678F',
  line: '#101B4F',
  accent: '#FFC72C',
  accentDeep: '#D99A00',
  sea: '#7CCBF2',
  seaDeep: '#4FA9DB',
  land: '#EEF0F8',
  landLine: '#8D97C4',
  good: '#14A55E',
  bad: '#E5384F',
  white: '#FFFFFF',
};

export const FACTION: Record<Faction, { color: string; dark: string; text: string; name: string }> = {
  RED: { color: '#F2475A', dark: '#A3202F', text: '#FFFFFF', name: 'الأحمر' },
  GREEN: { color: '#18B368', dark: '#0B6E40', text: '#FFFFFF', name: 'الأخضر' },
  BLUE: { color: '#3D6BFF', dark: '#1F3FA8', text: '#FFFFFF', name: 'الأزرق' },
  YELLOW: { color: '#FFC72C', dark: '#B98400', text: '#101B4F', name: 'الأصفر' },
};

export const F = {
  body: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
  heavy: 'Cairo_800ExtraBold',
  display: 'Lalezar_400Regular',
};

/** The chunky outline every card and button shares. */
export const STICKER = { borderWidth: 2.5, borderBottomWidth: 6, borderColor: C.line } as const;

/**
 * The UI is Arabic whatever the phone's language. When the platform is already mirrored (native
 * RTL) a plain row flows right-to-left; otherwise we reverse it ourselves.
 */
export const RTL = I18nManager.isRTL;
export const ROW: 'row' | 'row-reverse' = RTL ? 'row' : 'row-reverse';
/** Left-to-right regardless of direction, for number pads. */
export const ROW_LTR: 'row' | 'row-reverse' = RTL ? 'row-reverse' : 'row';
export const ALIGN_START = RTL ? undefined : ('right' as const);
/** `left` is swapped to `right` under native RTL; this keeps map coordinates unmirrored. */
export const PHYSICAL_LEFT: 'left' | 'right' = RTL ? 'right' : 'left';
export const PHYSICAL_RIGHT: 'left' | 'right' = RTL ? 'left' : 'right';
