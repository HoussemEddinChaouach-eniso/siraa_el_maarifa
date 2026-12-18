import { useState } from 'react';
import { View } from 'react-native';
import { chestCount, rollChest, weekEnd, type ChestReward } from '../engine/progression';
import { Rng, randomSeed } from '../engine/rng';
import { useStore } from '../state/profile';
import { Button, Card, Screen, T, buzz } from '../ui/components';
import { Chest } from '../ui/icons';
import { C, ROW } from '../ui/theme';
import { SizePicker } from './HomeScreen';
import { clock, useNow } from './HomeScreen';
import { ONLINE, play, type Go } from './routes';

const NAMES = {
  fifty_fifty: 'حذف إجابتين',
  ask_audience: 'سؤال الجمهور',
  targeting_tool: 'أداة التهديف',
  fortify: 'بناء الحصن',
  time_freeze: 'تجميد الوقت',
};

const describe = (r: ChestReward) =>
  r.type === 'gold' ? `${r.amount} ذهب` : r.type === 'adventure' ? 'مغامرة إضافية' : `أداة ${NAMES[r.powerup]}`;

export function WeeklyScreen({ go }: { go: Go }) {
  const { profile: p, setProfile } = useStore();
  const now = useNow();
  const [last, setLast] = useState<ChestReward | null>(null);
  const broke = p.energy.count < 1;
  const pending = p.pendingChests?.left ?? 0;

  const open = () => {
    const reward = rollChest(new Rng(randomSeed()), p.level);
    buzz('good');
    setLast(reward);
    setProfile((x) => {
      if (!x.pendingChests) return x;
      const left = x.pendingChests.left - 1;
      const next = { ...x, pendingChests: left > 0 ? { ...x.pendingChests, left } : null };
      if (reward.type === 'gold') next.gold = x.gold + reward.amount;
      else if (reward.type === 'adventure') next.energy = { ...x.energy, count: x.energy.count + reward.amount };
      else next.inventory = { ...x.inventory, [reward.powerup]: x.inventory[reward.powerup] + reward.amount };
      return next;
    });
  };

  return (
    <Screen title="تحدي الأسبوع" onBack={() => go({ name: 'home' })}>
      <Card>
        <T size={14} color={C.muted} center>ينتهي بعد</T>
        <T size={40} weight="display" center style={{ lineHeight: 54 }}>{clock(weekEnd(now) - now)}</T>
        <T size={16} weight="bold" center>خبرتك هذا الأسبوع: {p.week.xp}</T>
        <T size={13} color={C.muted} center>
          {p.week.xp > 0 ? `تنتظرك ${chestCount(p.week.xp)} صناديق عند نهاية الأسبوع` : 'العب مباراة واحدة على الأقل لتنال صناديق الأسبوع'}
        </T>
        <T size={12} color={C.muted} center>يبدأ كل تحدٍ يوم الأربعاء. كل 500 خبرة تضيف صندوقاً، من 5 إلى 15.</T>
      </Card>

      <Button label="العب ضد الآلة" disabled={broke} onPress={() => play(go, { kind: 'local', mode: 'WEEKLY_CHALLENGE', size: 3 })} />
      {ONLINE && (
        <>
          <Button kind="secondary" label="مغامرة مباشرة" disabled={broke} onPress={() => play(go, { kind: 'online', start: { t: 'queue', mode: 'WEEKLY_CHALLENGE', size: 3 } })} />
          <Button kind="secondary" label="ترتيب الأسبوع" onPress={() => go({ name: 'leaderboard' })} />
        </>
      )}

      {(pending > 0 || last) && (
        <Card tint={C.accent}>
          <T size={17} weight="heavy" center>{pending > 0 ? `صناديق للفتح: ${pending}` : 'فتحت كل الصناديق'}</T>
          <View style={{ flexDirection: ROW, flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
            {Array.from({ length: Math.min(pending, 15) }, (_, i) => <Chest key={i} size={34} />)}
          </View>
          {last && <T size={20} weight="display" center>حصلت على {describe(last)}</T>}
          {pending > 0 && <Button label="افتح صندوقاً" onPress={open} />}
        </Card>
      )}
      {p.weeklyBadges > 0 && <T size={14} color={C.muted} center>شارات الأسابيع التي شاركت فيها: {p.weeklyBadges}</T>}
    </Screen>
  );
}

void SizePicker;
