import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { connect, type Connection } from '../game/hosts';
import type { Board, LeaderRow, Period } from '../game/protocol';
import { useStore } from '../state/profile';
import { Card, Screen, T, Tabs } from '../ui/components';
import { C, ROW, STICKER } from '../ui/theme';
import type { Go } from './routes';

const FRIENDS_NEEDED = 5;

export function LeaderboardScreen({ go }: { go: Go }) {
  const { profile: p, settings } = useStore();
  const [board, setBoard] = useState<Board>('personal');
  const [period, setPeriod] = useState<Period>('weekly');
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [offline, setOffline] = useState(false);
  const conn = useRef<Connection | null>(null);
  const locked = board === 'friends' && p.friends.length < FRIENDS_NEEDED;

  useEffect(() => {
    try {
      conn.current = connect(
        settings.serverUrl,
        p,
        (m) => {
          // Ignore replies for a tab the player has already left.
          if (m.t === 'leaderboard') setRows(m.rows);
          if (m.t === 'error') setOffline(true);
        },
        () => setOffline(true),
        false,
      );
    } catch {
      setOffline(true);
    }
    return () => conn.current?.close();
  }, []);

  useEffect(() => {
    setRows(null);
    conn.current?.send({ t: 'leaderboard', board, period, friends: p.friends.map((f) => f.id) });
  }, [board, period]);

  return (
    <Screen title="المتصدرون" onBack={() => go({ name: 'home' })}>
      <Tabs<Board> value={board} onChange={setBoard} options={[['personal', 'ترتيبي'], ['friends', 'الأصدقاء'], ['national', 'الوطني'], ['global', 'العالمي']]} />
      <Tabs<Period> value={period} onChange={setPeriod} options={[['weekly', 'هذا الأسبوع'], ['alltime', 'كل الأوقات']]} />

      {offline ? (
        <Card>
          <T size={17} weight="heavy" center>الترتيب يحتاج إلى خادم اللعبة</T>
          <T size={13} color={C.muted} center>تعذر الاتصال. راجع العنوان في الإعدادات.</T>
          <T size={14} center>خبرتك هذا الأسبوع: {p.week.xp}</T>
          <T size={14} center>خبرتك الأساسية منذ البداية: {p.totalBaseXp}</T>
        </Card>
      ) : locked ? (
        <Card>
          <T size={15} center>يُفتح ترتيب الأصدقاء بعد لعبك مع {FRIENDS_NEEDED} أصدقاء في غرف خاصة. لديك {p.friends.length}.</T>
        </Card>
      ) : !rows ? (
        <T size={14} color={C.muted} center>جارٍ التحميل</T>
      ) : rows.length === 0 ? (
        <T size={14} color={C.muted} center>لا نتائج بعد. العب مباراة مباشرة لتظهر هنا.</T>
      ) : (
        <View style={{ gap: 6 }}>
          {rows.map((r) => (
            <View key={r.id} style={[s.row, r.id === p.id && { backgroundColor: C.accent }]}>
              <T size={20} weight="display" style={{ width: 34 }} center>{r.rank}</T>
              <T size={15} weight="bold" style={{ flex: 1 }}>{r.name}{r.id === p.id ? ' (أنت)' : ''}</T>
              <T size={12} color={C.muted}>{r.country}</T>
              <T size={16} weight="heavy">{r.xp}</T>
            </View>
          ))}
        </View>
      )}
      <T size={12} color={C.muted} center>الترتيب يحتسب المباريات المباشرة فقط. الأسبوعي بكل الخبرة، وكل الأوقات بالخبرة الأساسية.</T>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { ...STICKER, borderBottomWidth: 4, flexDirection: ROW, alignItems: 'center', gap: 10, backgroundColor: C.white, borderRadius: 14, padding: 8 },
});
