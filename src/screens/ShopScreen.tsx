import { View } from 'react-native';
import { PRICE, UNLOCK_LEVEL } from '../engine/rules';
import type { PowerupId } from '../engine/types';
import { useStore } from '../state/profile';
import { Button, Card, Gold, Screen, T, times } from '../ui/components';
import { Coin, Crowd, Halve, Hourglass, Shield, Target } from '../ui/icons';
import { C, ROW } from '../ui/theme';
import type { Go } from './routes';

const GOODS: { id: PowerupId; name: string; what: string; Icon: typeof Target; when: string }[] = [
  { id: 'fifty_fifty', name: 'حذف إجابتين خاطئتين', what: 'يمسح إجابتين خاطئتين من سؤال المبارزة فتبقى إجابتان فقط.', Icon: Halve, when: 'أثناء السؤال' },
  { id: 'time_freeze', name: 'تجميد الوقت', what: 'في المبارزة يضيف 5 ثوانٍ. وفي سؤال التقدير يعطيك الحكيم مجالاً يضم الجواب.', Icon: Hourglass, when: 'أثناء السؤال' },
  { id: 'ask_audience', name: 'سؤال الجمهور', what: 'يعرض نسب تصويت جمهور افتراضي. قد يخطئ في الأسئلة الصعبة.', Icon: Crowd, when: 'أثناء السؤال' },
  { id: 'targeting_tool', name: 'أداة التهديف', what: 'تهاجم بها أي منطقة خصم ولو بعيدة، عدا القلاع.', Icon: Target, when: 'عند اختيار الهجوم' },
  { id: 'fortify', name: 'بناء الحصن', what: 'درع على منطقتك أو قلعتك يتحمل هجوماً ناجحاً واحداً.', Icon: Shield, when: 'عند اختيار الهجوم' },
];

/** Gold buys skills. Anything you have not got can also be bought in the middle of a match. */
export function ShopScreen({ go }: { go: Go }) {
  const { profile, setProfile } = useStore();
  const buy = (id: PowerupId) =>
    setProfile((p) => (p.gold < PRICE[id] ? p : { ...p, gold: p.gold - PRICE[id], inventory: { ...p.inventory, [id]: p.inventory[id] + 1 } }));

  return (
    <Screen title="المتجر" onBack={() => go({ name: 'home' })} right={<Coin size={30} />}>
      <Card tint={C.accent}>
        <View style={{ flexDirection: ROW, justifyContent: 'space-between', alignItems: 'center' }}>
          <T size={17} weight="heavy">رصيدك</T>
          <Gold amount={profile.gold} size={22} />
        </View>
        <T size={13} color={C.navy}>تكسب الذهب من كل مباراة ومن إسقاط الأبراج. وإن نفدت أداة في منتصف المباراة فاضغط عليها لتشتريها فوراً.</T>
      </Card>

      {GOODS.map(({ id, name, what, Icon, when }) => {
        const owned = profile.inventory[id];
        const poor = profile.gold < PRICE[id];
        return (
          <Card key={id} style={{ gap: 6 }} >
            <View style={{ flexDirection: ROW, alignItems: 'center', gap: 12 }}>
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.soft, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={28} />
              </View>
              <View style={{ flex: 1 }}>
                <T size={17} weight="heavy">{name}</T>
                <T size={12} color={C.muted}>{when}، عندك {times(owned)}</T>
              </View>
            </View>
            <T size={13} color={C.muted}>{what}</T>
            <Button
              small
              testID={`buy-${id}`}
              label={poor ? `ينقصك ${PRICE[id] - profile.gold} ذهباً` : `اشترِ بـ ${PRICE[id]}`}
              icon={<Coin size={20} />}
              disabled={poor}
              onPress={() => buy(id)}
            />
          </Card>
        );
      })}
      <T size={12} color={C.muted} center>تُفتح لك أدوات مجاناً أيضاً عند بلوغ المستويات {Object.values(UNLOCK_LEVEL).filter((l) => l > 1).sort().join(' و')}.</T>
    </Screen>
  );
}
