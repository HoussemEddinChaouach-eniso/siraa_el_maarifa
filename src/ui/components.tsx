import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chevron, Coin } from './icons';
import { ALIGN_START, C, F, ROW, STICKER } from './theme';

export function T({
  children, size = 16, color = C.ink, weight = 'body', center, style, ...rest
}: TextProps & { children: ReactNode; size?: number; color?: string; weight?: keyof typeof F; center?: boolean }) {
  const base: TextStyle = {
    fontFamily: F[weight],
    fontSize: size,
    lineHeight: Math.round(size * (weight === 'display' ? 1.32 : 1.55)),
    color,
    writingDirection: 'rtl',
    textAlign: center ? 'center' : ALIGN_START,
  };
  return (
    <Text {...rest} style={[base, style]}>
      {children}
    </Text>
  );
}

/** "×3" with a left-to-right mark, so the sign stays in front of the number inside Arabic text. */
export const times = (n: number) => `\u200E×${n}`;

/** Arabic count phrase: 1 and 2 use the singular and dual forms, 3 to 10 the plural, the rest the singular accusative. */
export function count(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 0) return `بلا ${few}`;
  if (n === 1) return one;
  if (n === 2) return two;
  return `${n} ${n <= 10 ? few : many}`;
}

export const buzz = (kind: 'tap' | 'good' | 'bad') => {
  if (Platform.OS === 'web') return;
  const run =
    kind === 'tap'
      ? Haptics.selectionAsync()
      : Haptics.notificationAsync(kind === 'good' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  run.catch(() => {});
};

/** White sticker card with the shared navy outline. */
export function Card({ children, style, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; tint?: string }) {
  return <View style={[s.card, tint ? { backgroundColor: tint } : null, style]}>{children}</View>;
}

export function Button({
  label, onPress, kind = 'primary', disabled, icon, sub, style, small, testID, accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  icon?: ReactNode;
  sub?: string;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const fg = kind === 'danger' ? C.white : C.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        buzz('tap');
        onPress();
      }}
      style={({ pressed }) => [
        s.button,
        small && s.buttonSmall,
        kind === 'primary' && { backgroundColor: C.accent },
        kind === 'secondary' && { backgroundColor: C.white },
        kind === 'danger' && { backgroundColor: C.bad },
        pressed && { transform: [{ translateY: 3 }], borderBottomWidth: 3 },
        disabled && { opacity: 0.45 },
        style,
      ]}
    >
      <View style={s.buttonRow}>
        {icon}
        <T size={small ? 15 : 19} weight="heavy" color={fg} center>
          {label}
        </T>
      </View>
      {sub ? (
        <T size={12} color={kind === 'danger' ? C.white : C.muted} center style={{ marginTop: -2 }}>
          {sub}
        </T>
      ) : null}
    </Pressable>
  );
}

/** A segmented choice, laid out right to left. */
export function Tabs<V extends string>({ options, value, onChange }: { options: [V, string][]; value: V; onChange: (v: V) => void }) {
  return (
    <View style={s.tabs}>
      {options.map(([key, label]) => (
        <Pressable
          key={key}
          accessibilityRole="tab"
          accessibilityState={{ selected: key === value }}
          onPress={() => onChange(key)}
          style={[s.tab, key === value && { backgroundColor: C.navy }]}
        >
          <T size={14} weight="heavy" color={key === value ? C.white : C.navy} center>
            {label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

export function Meter({ value, color = C.accent, height = 14 }: { value: number; color?: string; height?: number }) {
  return (
    <View style={{ flexDirection: ROW, height, borderRadius: height, backgroundColor: C.soft, borderWidth: 2, borderColor: C.line, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color }} />
    </View>
  );
}

/** Gold amount with its coin. */
export function Gold({ amount, size = 16, color = C.ink }: { amount: number; size?: number; color?: string }) {
  return (
    <View style={{ flexDirection: ROW, alignItems: 'center', gap: 4 }}>
      <Coin size={size + 4} />
      <T size={size} weight="heavy" color={color}>{amount}</T>
    </View>
  );
}

/** Standard page: safe area, title bar with a back button, scrolling body. */
export function Screen({ title, onBack, children, right }: { title: string; onBack: () => void; children: ReactNode; right?: ReactNode }) {
  const inset = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: inset.top }}>
      <View style={s.bar}>
        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="رجوع" style={({ pressed }) => [s.back, pressed && { transform: [{ translateY: 2 }] }]}>
          <Chevron />
        </Pressable>
        <T size={30} weight="display" center style={{ flex: 1 }}>
          {title}
        </T>
        <View style={s.backSlot}>{right}</View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: inset.bottom + 32, gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

/** Dimmed full-screen overlay with a centred card. */
export function Dialog({ children }: { children: ReactNode }) {
  return (
    <View style={s.scrim}>
      <View style={[s.card, s.dialog]}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { ...STICKER, backgroundColor: C.card, borderRadius: 22, padding: 14, gap: 8 },
  button: { ...STICKER, paddingVertical: 11, paddingHorizontal: 18, borderRadius: 18, alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  buttonSmall: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, minHeight: 44, borderBottomWidth: 5 },
  buttonRow: { flexDirection: ROW, alignItems: 'center', gap: 8 },
  tabs: { ...STICKER, borderBottomWidth: 4, flexDirection: ROW, backgroundColor: C.white, borderRadius: 16, padding: 3, gap: 3 },
  tab: { flex: 1, paddingVertical: 7, borderRadius: 12 },
  bar: { flexDirection: ROW, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  back: { ...STICKER, borderBottomWidth: 4, width: 42, height: 42, borderRadius: 21, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  backSlot: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  scrim: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#101B4FCC', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 30 },
  dialog: { width: '100%', maxWidth: 380, padding: 20, gap: 12 },
});
