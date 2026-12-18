import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BADGES, BADGE_TIERS, BONUS_AFTER_MATCHES, badgeTier, xpToNext, type MatchReward } from '../engine/progression';
import type { MatchView } from '../engine/view';
import { useStore } from '../state/profile';
import { Button, Card, Gold, Meter, T, count } from '../ui/components';
import { Crown } from '../ui/icons';
import { Confetti, Enter, Pop } from '../ui/motion';
import { C, FACTION, ROW, STICKER } from '../ui/theme';

const POWERUP_NAME = {
  fifty_fifty: 'حذف إجابتين',
  ask_audience: 'سؤال الجمهور',
  targeting_tool: 'أداة التهديف',
  fortify: 'بناء الحصن',
  time_freeze: 'تجميد الوقت',
};

const PLACES = ['فزت بالمغامرة!', 'المركز الثاني', 'المركز الثالث', 'المركز الرابع'];

/** The left-to-right mark keeps the sign in front of the number inside Arabic text. */
const plus = (n: number) => `‎+${n}`;

export function Results({ view, reward, onHome, onAgain }: { view: MatchView; reward: MatchReward | null; onHome: () => void; onAgain: (() => void) | null }) {
  const { profile: p } = useStore();
  const inset = useSafeAreaInsets();
  const ranking = view.result!.ranking;
  const place = ranking.indexOf(view.you);
  const lines: [string, number][] = reward
    ? [
        ['نقاط الخبرة الأساسية', reward.xp.base],
        ['إضافية نسبة النقاط', reward.xp.scoreRatio],
        ['إضافية الخصم', reward.xp.opponentLevel],
        ['سلسلة الفوز', reward.xp.winStreak],
        ['سلسلة عدم الخسارة', reward.xp.undefeated],
      ]
    : [];

  return (
    <View style={s.root} testID="results">
      {place === 0 && <Confetti />}
      <ScrollView contentContainerStyle={[s.page, { paddingTop: inset.top + 20, paddingBottom: inset.bottom + 24 }]}>
        <Pop style={{ alignItems: 'center', gap: 6 }}>
          <View style={[s.badge, place === 0 && { backgroundColor: C.accent }]}>
            {place === 0 ? <Crown size={48} /> : <T size={40} weight="display" center style={{ lineHeight: 54 }}>{place + 1}</T>}
          </View>
          <T size={34} weight="display" center style={{ lineHeight: 46 }}>{PLACES[place]}</T>
          <T size={14} color={C.muted} center>
            {place === 0 ? 'أعلى مجموع نقاط في المباراة' : place === ranking.length - 1 ? 'جرّب مغامرة جديدة، فالخبرة تزيد مع كل مباراة' : 'كدت تصل إلى القمة'}
          </T>
        </Pop>

        <Card>
          {ranking.map((f, i) => {
            const player = view.players.find((x) => x.faction === f)!;
            const fg = FACTION[f].text;
            const lands = view.territories.filter((t) => t.owner_faction === f).length;
            return (
              <Enter key={f} delay={250 + i * 110} rise={10}>
                <View style={[s.row, { backgroundColor: FACTION[f].color }, f === view.you && { borderWidth: 3.5 }]}>
                  <View style={[s.rank, i === 0 && { backgroundColor: C.accent }]}>
                    <T size={18} weight="display" center style={{ lineHeight: 24 }}>{i + 1}</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T size={16} weight="heavy" color={fg}>{player.display_name}{f === view.you ? ' (أنت)' : player.is_bot ? ' (آلي)' : ''}</T>
                    <T size={12} color={fg}>{player.eliminated ? 'قلعة ساقطة' : `${count(lands, 'أرض واحدة', 'أرضان', 'أراضٍ', 'أرضاً')}، ${count(player.castle_hp, 'برج واحد', 'برجان', 'أبراج', 'برجاً')}`}</T>
                  </View>
                  <T size={24} weight="display" color={fg}>{player.score}</T>
                </View>
              </Enter>
            );
          })}
        </Card>

        {reward && (
          <Card tint={C.accent}>
            <View style={s.line}>
              <T size={18} weight="heavy">الذهب</T>
              <View style={{ flexDirection: ROW, alignItems: 'center', gap: 8 }}>
                <T size={20} weight="display">{plus(reward.gold)}</T>
                <Gold amount={p.gold} size={15} />
              </View>
            </View>
            <T size={12} color={C.navy}>أنفقه في المتجر على أدوات مثل حذف الإجابات الخاطئة</T>
          </Card>
        )}

        {reward && (
          <Card>
            {lines.filter(([, v], i) => i === 0 || v > 0).map(([label, v]) => (
              <View key={label} style={s.line}>
                <T size={14} color={C.muted}>{label}</T>
                <T size={14} weight="bold">{plus(v)}</T>
              </View>
            ))}
            {p.matches <= BONUS_AFTER_MATCHES && (
              <T size={12} color={C.muted}>تُفتح الإضافيات بعد {BONUS_AFTER_MATCHES} مباريات ({p.matches} من {BONUS_AFTER_MATCHES})</T>
            )}
            <View style={[s.line, { borderTopWidth: 2, borderColor: C.soft, paddingTop: 6 }]}>
              <T size={18} weight="heavy">مجموع الخبرة</T>
              <T size={22} weight="display">{plus(reward.xp.total)}</T>
            </View>
            <Meter value={p.xp / xpToNext(p.level)} />
            <T size={12} color={C.muted}>المستوى {p.level}: {p.xp} من {xpToNext(p.level)}</T>
          </Card>
        )}

        {reward && reward.levelsGained > 0 && (
          <Card tint={C.accent}>
            <T size={22} weight="display" center>ارتقيت إلى المستوى {p.level}</T>
            <T size={13} center>امتلأت مغامراتك من جديد</T>
            {reward.unlocked.map((id) => <T key={id} size={15} weight="bold" center>هدية: أداة {POWERUP_NAME[id]}</T>)}
          </Card>
        )}

        {reward?.newTiers.map((id) => (
          <Card key={id} tint={C.accent}>
            <T size={17} weight="heavy" center>
              {BADGES.find((b) => b.id === id)!.name}: الرتبة {badgeTier(p.badges[id])} من {BADGE_TIERS.length}
            </T>
          </Card>
        ))}

        {onAgain && <Button label="مغامرة جديدة" disabled={p.energy.count < 1} onPress={onAgain} />}
        <Button kind="secondary" label="العودة إلى الرئيسية" onPress={onHome} />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: C.bg, zIndex: 15 },
  page: { paddingHorizontal: 18, gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' },
  badge: { ...STICKER, width: 92, height: 92, borderRadius: 46, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  rank: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.white, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  row: { ...STICKER, borderBottomWidth: 4, flexDirection: ROW, alignItems: 'center', gap: 10, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 6 },
  line: { flexDirection: ROW, justifyContent: 'space-between', alignItems: 'center' },
});
