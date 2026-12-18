import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { topicLabel } from '../engine/topics';
import { connect, type Connection } from '../game/hosts';
import type { OpenRoom, PartyConfig } from '../game/protocol';
import { useStore } from '../state/profile';
import { Button, Card, Screen, Tabs, T } from '../ui/components';
import { C, ROW } from '../ui/theme';
import { PartyForm } from './PartyForm';
import { DEFAULT_SIZE, ONLINE, play, type Go } from './routes';

const REFRESH_MS = 4_000;

/** The rooms anyone can walk into, kept fresh while the screen is open. */
function useOpenRooms(url: string, enabled: boolean) {
  const { profile } = useStore();
  const [rooms, setRooms] = useState<OpenRoom[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let conn: Connection | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      conn = connect(
        url,
        profile,
        (m) => {
          if (m.t === 'welcome') {
            setOffline(false);
            conn?.send({ t: 'list_rooms' });
            timer = setInterval(() => conn?.send({ t: 'list_rooms' }), REFRESH_MS);
          } else if (m.t === 'rooms') setRooms(m.rooms);
        },
        () => setOffline(true),
        false,
      );
    } catch {
      setOffline(true);
    }
    return () => {
      clearInterval(timer);
      conn?.close();
    };
    // The profile only matters for the hello; reconnecting on every gold change would be noise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, enabled, tick]);

  return { rooms, offline, retry: () => (setOffline(false), setTick((n) => n + 1)) };
}

function RoomRow({ room, disabled, onJoin }: { room: OpenRoom; disabled: boolean; onJoin: () => void }) {
  return (
    <View style={{ flexDirection: ROW, alignItems: 'center', gap: 10 }} testID={`open-room-${room.code}`}>
      <View style={{ flex: 1 }}>
        <T size={16} weight="heavy" numberOfLines={1}>{room.host}</T>
        <T size={12} color={C.muted}>{topicLabel(room.topic)}، {room.rounds} جولات، اللاعبون {room.players} من {room.size}</T>
      </View>
      <Button small label="انضم" disabled={disabled} onPress={onJoin} accessibilityLabel={`انضم إلى غرفة ${room.host}`} />
    </View>
  );
}

/** Host a custom party (topic, players, rounds, open or closed), or step into somebody's open room. */
export function PartyScreen({ go }: { go: Go }) {
  const { profile, settings, setSettings } = useStore();
  const broke = profile.energy.count < 1;
  const saved = settings.party ?? { topic: 'mixed' as const, rounds: 7, open: false };
  const config: PartyConfig = { size: settings.size ?? DEFAULT_SIZE, ...saved };
  const { rooms, offline, retry } = useOpenRooms(settings.serverUrl, ONLINE);
  const [tab, setTab] = useState<'create' | 'browse'>('create');

  const change = (patch: Partial<PartyConfig>) => {
    const { size, ...rest } = patch;
    if (size) setSettings({ size });
    if (Object.keys(rest).length) setSettings({ party: { ...saved, ...rest } });
  };
  const create = () =>
    ONLINE
      ? play(go, { kind: 'online', start: { t: 'create_room', ...config } })
      : play(go, { kind: 'local', mode: 'FRIENDLY_ROOM', size: config.size, party: true, open: config.open, options: { topic: config.topic, capture_rounds: config.rounds } });

  return (
    <Screen title="غرفة مخصصة" onBack={() => go({ name: 'home' })}>
      <Tabs
        value={tab}
        onChange={setTab}
        options={[['create', 'أنشئ غرفتك'], ['browse', rooms?.length ? `غرف مفتوحة (${rooms.length})` : 'غرف مفتوحة']]}
      />

      {tab === 'create' ? (
      <Card>
        <T size={13} color={C.muted}>اختر الموضوع وعدد اللاعبين وجولات الانتزاع، ثم قرّر هل تظهر غرفتك للجميع أو تبقى بين أصدقائك.</T>
        <PartyForm value={config} onChange={change} />
        <Button
          label={config.open ? 'أنشئ غرفة مفتوحة' : 'أنشئ غرفة مغلقة'}
          sub={config.open ? 'تظهر في قائمة الغرف، ولك رمز ورابط أيضاً' : 'رمز ورابط دعوة تشاركهما مع أصدقائك'}
          disabled={broke}
          testID="create-party"
          onPress={create}
        />
        {broke && <T size={13} weight="bold" color={C.bad} center>نفدت مغامراتك</T>}
        {!ONLINE && <T size={12} color={C.muted} center>في المعاينة تلعب مع لاعبين آليين. الغرف الحقيقية تعمل في التطبيق مع الخادم.</T>}
      </Card>
      ) : (
      <Card>
        <T size={13} color={C.muted}>أي غرفة هنا تدخلها بلمسة واحدة. تتجدد القائمة كل بضع ثوانٍ.</T>
        {!ONLINE ? (
          <T size={13} color={C.muted}>قائمة الغرف المفتوحة تحتاج التطبيق والخادم.</T>
        ) : offline ? (
          <>
            <T size={13} color={C.bad} weight="bold">تعذر الاتصال بالخادم.</T>
            <Button small kind="secondary" label="حاول مرة أخرى" onPress={retry} />
          </>
        ) : rooms === null ? (
          <T size={13} color={C.muted}>جارٍ البحث عن غرف…</T>
        ) : rooms.length === 0 ? (
          <T size={13} color={C.muted}>لا توجد غرف مفتوحة الآن. أنشئ غرفة مفتوحة وسيراها اللاعبون هنا.</T>
        ) : (
          <View style={{ gap: 10 }}>
            {rooms.map((r) => (
              <RoomRow key={r.code} room={r} disabled={broke} onJoin={() => play(go, { kind: 'online', start: { t: 'join_room', code: r.code } })} />
            ))}
          </View>
        )}
      </Card>
      )}

      <Button kind="secondary" label="لدي رمز أو رابط دعوة" onPress={() => go({ name: 'friends' })} />
    </Screen>
  );
}
