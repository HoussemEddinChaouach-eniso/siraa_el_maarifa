import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { SIZES, parseInvite } from '../game/invite';
import { useStore } from '../state/profile';
import { Button, Card, Screen, T } from '../ui/components';
import { Link } from '../ui/icons';
import { ALIGN_START, C, F, ROW, STICKER } from '../ui/theme';
import { SizePicker } from './HomeScreen';
import { DEFAULT_SIZE, ONLINE, play, type Go } from './routes';

/** Make a room with an invitation link, or join a friend's room from a link or code. */
export function FriendsScreen({ go, invite }: { go: Go; invite?: { code: string; server?: string } }) {
  const { profile, settings, setSettings } = useStore();
  const [text, setText] = useState(invite?.code ?? '');
  const size = settings.size ?? DEFAULT_SIZE;
  const parsed = parseInvite(text);
  const broke = profile.energy.count < 1;
  const format = SIZES.find((x) => x.size === size)!;

  const create = () =>
    ONLINE
      ? play(go, { kind: 'online', start: { t: 'create_room', size } })
      : play(go, { kind: 'local', mode: 'FRIENDLY_ROOM', size, party: true });

  return (
    <Screen title="العب مع الأصدقاء" onBack={() => go({ name: 'home' })}>
      {invite && (
        <Card tint={C.accent}>
          <T size={17} weight="heavy" center>دعاك صديقك إلى غرفة</T>
          <Button
            label={`انضم إلى ${invite.code}`}
            disabled={broke || !ONLINE}
            testID="join-invite"
            onPress={() => play(go, { kind: 'online', start: { t: 'join_room', code: invite.code }, server: invite.server })}
          />
          {broke && <T size={13} weight="bold" color={C.bad} center>نفدت مغامراتك</T>}
        </Card>
      )}

      <Card>
        <T size={21} weight="display">أنشئ غرفة</T>
        <T size={13} color={C.muted}>اختر عدد اللاعبين. تحصل على رابط دعوة ترسله لأصدقائك، وكل مقعد يبقى فارغاً يملؤه لاعب آلي.</T>
        <SizePicker value={size} onChange={(v) => setSettings({ size: v })} />
        <Button label={`أنشئ غرفة ${format.label}`} sub="رابط دعوة ورمز من خمسة أحرف" disabled={broke} onPress={create} />
        <Button kind="secondary" label="غرفة مخصصة" sub="الموضوع والجولات وغرفة مفتوحة للجميع" onPress={() => go({ name: 'party' })} />
        {!ONLINE && <T size={12} color={C.muted} center>في المعاينة تلعب مع لاعبين آليين. الدعوة الحقيقية تعمل في التطبيق مع الخادم.</T>}
      </Card>

      <Card>
        <View style={{ flexDirection: ROW, alignItems: 'center', gap: 8 }}>
          <Link />
          <T size={21} weight="display">انضم إلى غرفة</T>
        </View>
        <T size={13} color={C.muted}>الصق رابط الدعوة أو اكتب الرمز.</T>
        <TextInput
          value={text}
          onChangeText={setText}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="الرابط أو الرمز"
          placeholderTextColor={C.muted}
          accessibilityLabel="رابط الدعوة أو رمز الغرفة"
          testID="join-input"
          style={[s.input, { writingDirection: 'ltr', textAlign: 'center' }]}
        />
        <Button
          kind="secondary"
          label={parsed ? `انضم إلى ${parsed.code}` : 'انضم'}
          disabled={broke || !parsed || !ONLINE}
          onPress={() => parsed && play(go, { kind: 'online', start: { t: 'join_room', code: parsed.code }, server: parsed.server ?? invite?.server })}
        />
        {!ONLINE && <T size={12} color={C.muted} center>الانضمام إلى غرفة صديق يحتاج التطبيق والخادم.</T>}
        {broke && <T size={13} weight="bold" color={C.bad} center>نفدت مغامراتك</T>}
      </Card>

      {profile.friends.length > 0 && (
        <Card>
          <T size={15} weight="heavy">لعبت معهم ({profile.friends.length})</T>
          {profile.friends.map((f) => <T key={f.id} size={14} color={C.muted}>{f.name}</T>)}
        </Card>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  input: { ...STICKER, borderBottomWidth: 4, backgroundColor: C.soft, borderRadius: 14, fontSize: 16, paddingVertical: 10, paddingHorizontal: 12, color: C.ink, fontFamily: F.bold },
});
void ALIGN_START;
