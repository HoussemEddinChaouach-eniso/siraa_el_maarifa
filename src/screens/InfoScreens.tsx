import { StyleSheet, TextInput, View } from 'react-native';
import { BADGES, BADGE_TIERS, badgeTier } from '../engine/progression';
import type { BotTier } from '../engine/types';
import { useStore } from '../state/profile';
import { Card, Screen, T, Tabs } from '../ui/components';
import { Burst, Crown, Flame, Gem, Shield, Swords } from '../ui/icons';
import { ALIGN_START, C, F, ROW, STICKER } from '../ui/theme';
import { ONLINE, type Go } from './routes';

const BADGE_ICON = { invincible: Shield, undefeated: Flame, world_champion: Crown, artillery: Burst, xp_slayer: Swords, xp_collector: Gem };

export function BadgesScreen({ go }: { go: Go }) {
  const { profile } = useStore();
  return (
    <Screen title="الإنجازات" onBack={() => go({ name: 'home' })}>
      {BADGES.map((b) => {
        const count = profile.badges[b.id];
        const tier = badgeTier(count);
        const Icon = BADGE_ICON[b.id];
        return (
          <Card key={b.id}>
            <View style={{ flexDirection: ROW, alignItems: 'center', gap: 12 }}>
              <Icon size={36} color={tier ? C.accentDeep : C.landLine} />
              <View style={{ flex: 1 }}>
                <T size={17} weight="heavy">{b.name}</T>
                <T size={13} color={C.muted}>{b.how}</T>
              </View>
            </View>
            <View style={{ flexDirection: ROW, alignItems: 'center', gap: 5 }}>
              {BADGE_TIERS.map((_, i) => <View key={i} style={[s.tier, i < tier && { backgroundColor: C.accent }]} />)}
              <T size={12} color={C.muted} style={{ flex: 1 }}>
                {tier === BADGE_TIERS.length ? 'أعلى رتبة' : `${count} من ${BADGE_TIERS[tier]}`}
              </T>
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

const COUNTRIES: [string, string][] = [['TN', 'تونس'], ['DZ', 'الجزائر'], ['MA', 'المغرب'], ['LY', 'ليبيا'], ['EG', 'مصر'], ['SA', 'السعودية']];

export function SettingsScreen({ go }: { go: Go }) {
  const { profile, settings, setProfile, setSettings } = useStore();
  return (
    <Screen title="الإعدادات" onBack={() => go({ name: 'home' })}>
      <Card>
        <T size={18} weight="display">الملف الشخصي</T>
        <T size={14} weight="heavy">اسمك في اللعبة</T>
        <TextInput
          value={profile.name}
          onChangeText={(name) => setProfile((p) => ({ ...p, name: name.slice(0, 20) }))}
          onBlur={() => setProfile((p) => (p.name.trim() ? p : { ...p, name: 'محارب' }))}
          accessibilityLabel="اسمك في اللعبة"
          style={s.input}
        />
        <T size={14} weight="heavy">بلدك (للترتيب الوطني)</T>
        <Tabs value={profile.country} onChange={(country) => setProfile((p) => ({ ...p, country }))} options={COUNTRIES.slice(0, 3)} />
        <Tabs value={profile.country} onChange={(country) => setProfile((p) => ({ ...p, country }))} options={COUNTRIES.slice(3)} />
      </Card>
      <Card>
        <T size={18} weight="display">اللعب</T>
        <T size={14} weight="heavy">قوة اللاعبين الآليين ضدك</T>
        <Tabs<BotTier> value={settings.tier} onChange={(tier) => setSettings({ tier })} options={[['easy', 'سهل'], ['medium', 'متوسط'], ['hard', 'صعب']]} />
        <T size={14} weight="heavy">الخلفية المتحركة في الصفحة الرئيسية</T>
        <Tabs<'on' | 'off'> value={settings.motion === false ? 'off' : 'on'} onChange={(v) => setSettings({ motion: v === 'on' })} options={[['on', 'تشغيل'], ['off', 'إيقاف']]} />
        <T size={12} color={C.muted}>يوقف هذا أيضاً حركة الكاميرا على الخريطة والتأثيرات في المباراة.</T>
      </Card>
      {ONLINE && (
        <Card>
          <T size={18} weight="display">الاتصال</T>
          <T size={14} weight="heavy">عنوان خادم اللعبة</T>
          <TextInput
            value={settings.serverUrl}
            onChangeText={(serverUrl) => setSettings({ serverUrl: serverUrl.trim() })}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="عنوان خادم اللعبة"
            style={[s.input, { textAlign: 'left', writingDirection: 'ltr' }]}
          />
          <T size={12} color={C.muted}>مثال: ws://192.168.1.20:8787</T>
        </Card>
      )}
    </Screen>
  );
}

const RULES: [string, string][] = [
  ['الخريطة', 'العالم مقسّم إلى 22 منطقة. يلعب من اثنين إلى أربعة لاعبين (1 ضد 1، أو 1 ضد 2، أو 1 ضد 3) وكل لاعب يلعب لنفسه. لكل واحد قلعة من ثلاثة أبراج قيمتها 1000 نقطة.'],
  ['بناء القلاع', 'تبدأ المباراة بسؤال تقدير واحد لكل اللاعبين. الأقرب جواباً يبني قلعته أولاً حيث يشاء، ثم الثاني، وهكذا (وعند التساوي يفوز الأسرع). لا تبنَ قلعة على أرض قلعة أخرى ولا بجوارها.'],
  ['مرحلة الانتزاع', 'أسئلة تقدير تتتابع حتى تمتلئ الخريطة. بعد كل سؤال يختار الأقرب جواباً منطقتين، ويختار الثاني منطقة واحدة، ولا يختار الباقون شيئاً. وعند التساوي يفوز الأسرع. لا تختار إلا أرضاً حرّة تجاور أراضيك (براً أو عبر بحر قصير)، فتتوسع مملكتك من قلعتك دون قفز. ومن حوصر من كل جهة تنتقل منطقته إلى الأقرب بعده.'],
  ['مرحلة المعركة', 'ثلاث جولات، في كل منها أربع هجمات. تهاجم منطقة خصم تجاور مناطقك براً أو عبر بحر قصير، ويجيب الطرفان عن سؤال بأربعة خيارات.'],
  ['من يربح المبارزة', 'تنتزع المنطقة إن أصبت وأخطأ خصمك. إن أصبتما معاً يحسم سؤال تقدير. إن أخطأت يربح المدافع 100 نقطة.'],
  ['حصار القلاع', 'كل فوز يهدم برجاً وتواصل الهجوم فوراً. سقوط الأبراج الثلاثة يقصي صاحبها وتصير أراضيه لك.'],
  ['الذهب والأدوات', 'تكسب ذهباً من كل مباراة. اشتر به أدوات مثل حذف إجابتين خاطئتين، أو اشترها أثناء السؤال إن نفدت.'],
  ['النقاط', 'المنطقة 200، وبعد انتزاعها 300 ثم 400. صاحب أعلى مجموع في النهاية يفوز.'],
  ['غرفة مخصصة', 'من «غرفة مخصصة» يختار صاحب الغرفة موضوع الأسئلة (جغرافيا، تاريخ، علوم، ثقافة، رياضة أو منوّعة) وعدد اللاعبين وعدد جولات الانتزاع من 3 إلى 7. الغرفة المفتوحة تظهر في قائمة يدخلها منها أي لاعب بلمسة، والمغلقة لا يدخلها إلا من معه الرمز أو الرابط.'],
];

export function HelpScreen({ go }: { go: Go }) {
  return (
    <Screen title="كيف تلعب" onBack={() => go({ name: 'home' })}>
      {RULES.map(([title, body]) => (
        <Card key={title}>
          <T size={18} weight="display">{title}</T>
          <T size={15}>{body}</T>
        </Card>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  tier: { width: 14, height: 14, borderRadius: 4, backgroundColor: C.soft, borderWidth: 2, borderColor: C.line, transform: [{ rotate: '45deg' }] },
  input: { ...STICKER, borderBottomWidth: 4, backgroundColor: C.white, borderRadius: 14, fontSize: 17, paddingHorizontal: 12, paddingVertical: 10, color: C.ink, fontFamily: F.bold, textAlign: ALIGN_START ?? 'auto' },
});
