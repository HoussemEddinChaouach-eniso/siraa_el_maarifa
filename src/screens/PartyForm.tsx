import { Pressable, StyleSheet, View } from 'react-native';
import { MAX_CAPTURE_ROUNDS, MIN_CAPTURE_ROUNDS, TOPIC_LIST, topicLabel } from '../engine/topics';
import type { PartyConfig } from '../game/protocol';
import { T } from '../ui/components';
import { C, ROW, STICKER } from '../ui/theme';
import { SizePicker } from './HomeScreen';

const ROUNDS = Array.from({ length: MAX_CAPTURE_ROUNDS - MIN_CAPTURE_ROUNDS + 1 }, (_, i) => MIN_CAPTURE_ROUNDS + i);

export const roundsNote = (rounds: number) =>
  rounds >= MAX_CAPTURE_ROUNDS ? 'سبع جولات تملأ الخريطة كلها قبل المعركة' : `${rounds} جولات: تبقى بعض الأراضي محايدة ثم تبدأ المعركة`;

function Label({ children }: { children: string }) {
  return <T size={15} weight="heavy">{children}</T>;
}

/** What the host decides: topic, players, land-grab rounds, and whether anyone may walk in. */
export function PartyForm({ value, onChange }: { value: PartyConfig; onChange: (patch: Partial<PartyConfig>) => void }) {
  const topic = TOPIC_LIST.find((t) => t.id === value.topic)!;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 6 }}>
        <Label>الموضوع</Label>
        <View style={s.wrap}>
          {TOPIC_LIST.map((t) => {
            const on = t.id === value.topic;
            return (
              <Pressable
                key={t.id}
                testID={`topic-${t.id}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => onChange({ topic: t.id })}
                style={[s.chip, on && s.chipOn]}
              >
                <T size={14} weight="heavy" color={on ? C.white : C.navy} center>{t.label}</T>
              </Pressable>
            );
          })}
        </View>
        <T size={12} color={C.muted}>{topic.sub}</T>
      </View>

      <View style={{ gap: 6 }}>
        <Label>عدد اللاعبين</Label>
        <SizePicker value={value.size} onChange={(size) => onChange({ size })} />
      </View>

      <View style={{ gap: 6 }}>
        <Label>جولات الانتزاع</Label>
        <View style={{ flexDirection: ROW, gap: 8 }}>
          {ROUNDS.map((n) => {
            const on = n === value.rounds;
            return (
              <Pressable
                key={n}
                testID={`rounds-${n}`}
                accessibilityRole="radio"
                accessibilityLabel={`${n} جولات`}
                accessibilityState={{ selected: on }}
                onPress={() => onChange({ rounds: n })}
                style={[s.chip, s.round, on && s.chipOn]}
              >
                <T size={18} weight="display" color={on ? C.white : C.navy} center style={{ lineHeight: 26 }}>{n}</T>
              </Pressable>
            );
          })}
        </View>
        <T size={12} color={C.muted}>{roundsNote(value.rounds)}</T>
      </View>

      <View style={{ gap: 6 }}>
        <Label>نوع الغرفة</Label>
        <View style={{ flexDirection: ROW, gap: 8 }}>
          {([[true, 'مفتوحة', 'تظهر في قائمة الغرف ويدخلها أي لاعب'], [false, 'مغلقة', 'لا يدخلها إلا من معه الرمز أو الرابط']] as const).map(([open, label, sub]) => {
            const on = value.open === open;
            return (
              <Pressable
                key={label}
                testID={open ? 'room-open' : 'room-closed'}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => onChange({ open })}
                style={[s.kind, on && s.chipOn]}
              >
                <T size={17} weight="display" color={on ? C.white : C.navy} center style={{ lineHeight: 24 }}>{label}</T>
                <T size={12} color={on ? '#C9D4FF' : C.muted} center>{sub}</T>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** The same settings, read-only: for the guests waiting in a room. */
export function PartyFacts({ config }: { config: PartyConfig }) {
  const facts = [
    ['الموضوع', topicLabel(config.topic)],
    ['جولات الانتزاع', String(config.rounds)],
    ['الغرفة', config.open ? 'مفتوحة' : 'مغلقة'],
  ];
  return (
    <View style={{ flexDirection: ROW, gap: 8 }}>
      {facts.map(([k, v]) => (
        <View key={k} style={s.fact}>
          <T size={12} color={C.muted} center>{k}</T>
          <T size={15} weight="heavy" center>{v}</T>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: ROW, flexWrap: 'wrap', gap: 8 },
  chip: { ...STICKER, borderBottomWidth: 4, backgroundColor: C.white, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: C.navy },
  round: { flex: 1, paddingHorizontal: 0 },
  kind: { ...STICKER, borderBottomWidth: 5, flex: 1, backgroundColor: C.white, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center', gap: 1 },
  fact: { flex: 1, backgroundColor: C.soft, borderRadius: 12, borderWidth: 2, borderColor: C.line, paddingVertical: 4, paddingHorizontal: 6 },
});
