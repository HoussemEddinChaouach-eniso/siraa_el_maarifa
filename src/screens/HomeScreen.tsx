import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_ADVENTURES, msToNextAdventure, xpToNext } from '../engine/progression';
import { SIZES } from '../game/invite';
import type { PartySize } from '../game/protocol';
import { useStore } from '../state/profile';
import { Button, Card, Gold, Meter, T, buzz } from '../ui/components';
import { Backdrop } from '../ui/Backdrop';
import { Hero } from '../ui/Hero';
import { Bag, Burst, Chest, Crown, Gem, Shield, Swords } from '../ui/icons';
import { Enter } from '../ui/motion';
import { C, F, FACTION, ROW, STICKER } from '../ui/theme';
import { DEFAULT_SIZE, ONLINE, play, type Go } from './routes';

export function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const days = Math.floor(total / 86400);
  const hms = [Math.floor(total / 3600) % 24, Math.floor(total / 60) % 60, total % 60].map((n) => String(n).padStart(2, '0')).join(':');
  const label = days === 1 ? 'يوم' : days === 2 ? 'يومان' : `${days} أيام`;
  return days ? `${label} و${hms}` : hms;
}

export function useNow(every = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

/** Choose how many players: 1 vs 1, 1 vs 2 or 1 vs 3. Each seat is one player; everybody plays for themselves. */
export function SizePicker({ value, onChange }: { value: PartySize; onChange: (s: PartySize) => void }) {
  return (
    <View style={{ flexDirection: ROW, gap: 8 }}>
      {SIZES.map(({ size, label, sub }) => {
        const on = value === size;
        return (
          <Pressable
            key={size}
            testID={`size-${size}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(size)}
            style={[s.size, on && { backgroundColor: C.navy }]}
          >
            <View style={{ flexDirection: 'row', gap: 3 }}>
              {Array.from({ length: size }, (_, i) => (
                <View key={i} style={[s.dot, { backgroundColor: on ? C.accent : C.navy }]} />
              ))}
            </View>
            <T size={17} weight="display" color={on ? C.white : C.navy} center>{label}</T>
            <T size={12} color={on ? '#C9D4FF' : C.muted} center>{sub}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The one big button on the page: start a match. */
function PlayButton({ label, sub, disabled, onPress }: { label: string; sub: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        buzz('tap');
        onPress();
      }}
      style={({ pressed }) => [s.play, pressed && { transform: [{ translateY: 4 }], borderBottomWidth: 4 }, disabled && { opacity: 0.45 }]}
    >
      <View style={s.playIcon}>
        <Swords size={30} color={C.white} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={27} weight="display" style={{ lineHeight: 36 }}>{label}</T>
        <T size={13} weight="bold" color={C.navy} style={{ marginTop: -4 }}>{sub}</T>
      </View>
    </Pressable>
  );
}

/** A menu entry: a coloured icon above its name. */
function Tile({ label, icon, tint, onPress }: { label: string; icon: ReactNode; tint: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        buzz('tap');
        onPress();
      }}
      style={({ pressed }) => [s.tile, pressed && { transform: [{ translateY: 3 }], borderBottomWidth: 3 }]}
    >
      <View style={[s.tileIcon, { backgroundColor: tint }]}>{icon}</View>
      <T size={13} weight="heavy" center numberOfLines={1}>{label}</T>
    </Pressable>
  );
}

export function HomeScreen({ go }: { go: Go }) {
  const { profile: p, settings, setSettings } = useStore();
  const now = useNow();
  const inset = useSafeAreaInsets();
  const energy = p.energy.count;
  const broke = energy < 1;
  const size = settings.size ?? DEFAULT_SIZE;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop />
      <ScrollView contentContainerStyle={[s.page, { paddingTop: inset.top + 12, paddingBottom: inset.bottom + 24 }]}>
        <T size={46} weight="display" center testID="title" style={{ lineHeight: 60 }}>صراع المعرفة</T>
        <View style={s.hero}>
          <Hero height={184} />
        </View>

        <Enter rise={10}>
          <Card>
            <View style={{ flexDirection: ROW, alignItems: 'center', gap: 12 }}>
              <View>
                <View style={s.avatar}>
                  <T size={28} weight="display" center style={{ lineHeight: 38 }}>{Array.from(p.name.trim())[0] ?? '؟'}</T>
                </View>
                <View style={s.level}>
                  <T size={12} weight="heavy" color={C.white} center style={{ lineHeight: 16 }}>{p.level}</T>
                </View>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: ROW, justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <T size={19} weight="heavy" numberOfLines={1} style={{ flex: 1 }}>{p.name}</T>
                  <Pressable accessibilityRole="button" accessibilityLabel="المتجر" onPress={() => go({ name: 'shop' })} style={s.gold}>
                    <Gold amount={p.gold} size={15} />
                  </Pressable>
                </View>
                <Meter value={p.xp / xpToNext(p.level)} height={12} />
                <T size={12} color={C.muted}>المستوى {p.level}: {p.xp} من {xpToNext(p.level)} خبرة</T>
              </View>
            </View>
            <View style={{ flexDirection: ROW, alignItems: 'center', gap: 7 }}>
              <T size={14} weight="bold">المغامرات</T>
              {Array.from({ length: MAX_ADVENTURES }, (_, i) => (
                <View key={i} style={[s.pip, i < energy && { backgroundColor: C.accent }]} />
              ))}
              {energy > MAX_ADVENTURES && <T size={13} weight="bold">+{energy - MAX_ADVENTURES}</T>}
              <T size={12} color={C.muted} style={{ flex: 1 }}>
                {energy < MAX_ADVENTURES ? `التالية بعد ${clock(msToNextAdventure(p.energy, now))}` : ''}
              </T>
            </View>
          </Card>
        </Enter>

        {broke && <T size={14} weight="bold" color={C.bad} center>نفدت مغامراتك. تتجدد واحدة كل 8 ساعات.</T>}

        <SizePicker value={size} onChange={(v) => setSettings({ size: v })} />

        <PlayButton
          label="العب ضد الآلة"
          sub="دون إنترنت"
          disabled={broke}
          onPress={() => play(go, { kind: 'local', mode: size === 2 ? 'DUEL_1V1' : 'STANDARD_ADVENTURE', size })}
        />
        <View style={{ flexDirection: ROW, gap: 10 }}>
          <Button
            kind="secondary"
            label="عبر الإنترنت"
            sub={ONLINE ? 'خصوم حقيقيون' : 'في التطبيق مع الخادم'}
            disabled={broke || !ONLINE}
            style={{ flex: 1 }}
            onPress={() => play(go, { kind: 'online', start: { t: 'queue', mode: 'STANDARD_ADVENTURE', size } })}
          />
          <Button
            kind="secondary"
            label="مع الأصدقاء"
            sub="غرفة ورابط دعوة"
            disabled={broke}
            style={{ flex: 1 }}
            onPress={() => go({ name: 'friends' })}
          />
        </View>
        <Button
          kind="secondary"
          label="غرفة مخصصة"
          sub="اختر الموضوع والجولات، وافتحها للجميع أو أغلقها"
          disabled={broke}
          testID="custom-party"
          onPress={() => go({ name: 'party' })}
        />

        <View style={s.grid}>
          {(
            [
              ['shop', 'المتجر', <Bag key="i" size={26} />, '#FFD966'],
              ['weekly', 'تحدي الأسبوع', <Chest key="i" size={28} />, '#FFB3BC'],
              ['leaderboard', 'المتصدرون', <Crown key="i" size={26} />, '#B9C8FF'],
              ['badges', 'الإنجازات', <Gem key="i" size={26} />, '#A8EBC9'],
              ['help', 'كيف تلعب', <Shield key="i" size={26} />, '#A9DCF5'],
              ['settings', 'الإعدادات', <Burst key="i" size={26} />, '#DDE3F7'],
            ] as const
          ).filter(([name]) => ONLINE || name !== 'leaderboard').map(([name, label, icon, tint]) => (
            <Tile key={name} label={label} icon={icon} tint={tint} onPress={() => go({ name })} />
          ))}
        </View>
        {p.pendingChests && <T size={14} weight="bold" center>لديك {p.pendingChests.left} صناديق تنتظر في تحدي الأسبوع</T>}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, gap: 10, width: '100%', maxWidth: 480, alignSelf: 'center' },
  hero: { ...STICKER, borderRadius: 26, overflow: 'hidden', backgroundColor: C.sea, height: 184 },
  avatar: { ...STICKER, borderBottomWidth: 4, width: 58, height: 58, borderRadius: 29, backgroundColor: FACTION.YELLOW.color, alignItems: 'center', justifyContent: 'center' },
  level: { position: 'absolute', bottom: -4, right: -4, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: C.navy, borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  gold: { backgroundColor: C.soft, borderRadius: 12, borderWidth: 2, borderColor: C.line, paddingHorizontal: 8, paddingVertical: 1 },
  play: { ...STICKER, borderRadius: 24, backgroundColor: C.accent, flexDirection: ROW, alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingVertical: 12, minHeight: 78 },
  playIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' },
  tileIcon: { width: 52, height: 52, borderRadius: 26, borderWidth: 2.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  pip: { width: 15, height: 15, borderRadius: 8, backgroundColor: C.soft, borderWidth: 2, borderColor: C.line },
  grid: { flexDirection: ROW, flexWrap: 'wrap', gap: 8 },
  tile: { ...STICKER, borderBottomWidth: 5, flexBasis: '30%', flexGrow: 1, backgroundColor: C.white, borderRadius: 18, alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 4 },
  size: { ...STICKER, borderBottomWidth: 5, flex: 1, backgroundColor: C.white, borderRadius: 18, paddingVertical: 8, alignItems: 'center', gap: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
void F;
