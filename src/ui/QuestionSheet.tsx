import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { nodeById } from '../engine/map';
import { PICKS, PRICE } from '../engine/rules';
import type { ClientAction, Faction, PowerupId } from '../engine/types';
import type { MatchView, QuestionView } from '../engine/view';
import { Button, Gold, Meter, T, buzz, times } from './components';
import { Crowd, Halve, Hourglass } from './icons';
import { Enter } from './motion';
import { C, FACTION, PHYSICAL_RIGHT, ROW, ROW_LTR, STICKER } from './theme';

/** Counts down locally from the remaining time the host reported with this view. */
export function useCountdown(remaining: number, stamp: unknown): number {
  const [left, setLeft] = useState(remaining);
  useEffect(() => {
    const end = Date.now() + remaining;
    setLeft(remaining);
    const timer = setInterval(() => setLeft(Math.max(0, end - Date.now())), 100);
    return () => clearInterval(timer);
  }, [stamp]);
  return left;
}

const LETTERS = ['أ', 'ب', 'ج', 'د'];
const KEYS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['±', '0', '.']];

function Keypad({ onSubmit }: { onSubmit: (n: number) => void }) {
  const [text, setText] = useState('');
  const value = Number(text);
  const valid = text !== '' && text !== '-' && Number.isFinite(value);

  const press = (k: string) => {
    buzz('tap');
    setText((t) => {
      if (k === '⌫') return t.slice(0, -1);
      if (k === '±') return t.startsWith('-') ? t.slice(1) : `-${t}`;
      if (k === '.') return t.includes('.') ? t : `${t || '0'}.`;
      return t.replace('-', '').length >= 7 ? t : t + k;
    });
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: ROW_LTR, gap: 8 }}>
        <View style={s.display} accessibilityLabel="تقديرك">
          <T size={28} weight="display" color={text ? C.ink : C.muted} center style={{ writingDirection: 'ltr' }}>
            {text || 'تقديرك'}
          </T>
        </View>
        <Pressable onPress={() => press('⌫')} style={[s.key, s.erase]} accessibilityRole="button" accessibilityLabel="مسح">
          <T size={22} color={C.ink} center>⌫</T>
        </Pressable>
      </View>
      {KEYS.map((row) => (
        <View key={row[0]} style={{ flexDirection: ROW_LTR, gap: 8 }}>
          {row.map((k) => (
            <Pressable key={k} testID={`key-${k}`} accessibilityRole="button" onPress={() => press(k)} style={({ pressed }) => [s.key, pressed && { backgroundColor: C.accent, transform: [{ translateY: 2 }] }]}>
              <T size={22} weight="bold" color={C.ink} center>{k}</T>
            </Pressable>
          ))}
        </View>
      ))}
      <Button label="أرسل التقدير" disabled={!valid} onPress={() => onSubmit(value)} />
    </View>
  );
}

const POWERUP_LABEL = {
  fifty_fifty: 'احذف إجابتين خاطئتين',
  ask_audience: 'سؤال الجمهور',
  time_freeze: 'تجميد الوقت',
} as const;

const SHORT = { fifty_fifty: 'حذف إجابتين', ask_audience: 'الجمهور', time_freeze: 'تجميد الوقت' } as const;

/** Skills for this question. With none left in stock, a tap spends gold to buy one on the spot. */
function Tools({ view, q, send }: { view: MatchView; q: QuestionView; send: (a: ClientAction) => void }) {
  const me = view.players.find((p) => p.faction === view.you)!;
  const ids = q.kind === 'mcq' ? (['fifty_fifty', 'ask_audience', 'time_freeze'] as const) : (['time_freeze'] as const);
  const used: Record<string, boolean> = {
    fifty_fifty: q.hidden.length > 0,
    ask_audience: !!q.audience,
    time_freeze: q.kind === 'mcq' ? q.frozen : !!q.hint,
  };
  const icon = (id: PowerupId) => (id === 'fifty_fifty' ? <Halve size={22} /> : id === 'ask_audience' ? <Crowd size={22} /> : <Hourglass size={22} />);

  return (
    <View style={{ flexDirection: ROW, gap: 8 }}>
      {ids.map((id) => {
        const count = me.powerups[id] ?? 0;
        const buy = count < 1;
        const off = used[id] || (buy && (me.gold ?? 0) < PRICE[id]);
        const label = id === 'time_freeze' && q.kind === 'estimate' ? 'استشارة الحكيم' : SHORT[id];
        return (
          <Pressable
            key={id}
            testID={`power-${id}`}
            accessibilityRole="button"
            accessibilityLabel={`${POWERUP_LABEL[id]}${buy ? `، بسعر ${PRICE[id]} ذهباً` : ''}`}
            disabled={off}
            onPress={() => send({ type: 'powerup', powerup: id, buy })}
            style={({ pressed }) => [s.tool, off && { opacity: 0.4 }, pressed && { transform: [{ translateY: 2 }] }]}
          >
            {icon(id)}
            <T size={12} weight="heavy" center numberOfLines={1} style={{ lineHeight: 16 }}>{label}</T>
            {used[id] ? <T size={12} color={C.muted} center>مستعملة</T> : buy ? <Gold amount={PRICE[id]} size={12} /> : <T size={12} weight="heavy" center>{times(count)}</T>}
          </Pressable>
        );
      })}
    </View>
  );
}

/** "ل" plus a name: لسندباد, but للإدريسي (the article merges). */
const lam = (n: string) => (n.startsWith('ال') ? `لل${n.slice(2)}` : `ل${n}`);

const name = (view: MatchView, f: Faction) => (f === view.you ? 'أنت' : view.players.find((p) => p.faction === f)!.display_name);

function Chip({ f, children }: { f: Faction; children: ReactNode }) {
  return (
    <View style={[s.chip, { backgroundColor: FACTION[f].color }]}>
      <T size={12} weight="heavy" color={FACTION[f].text} center style={{ lineHeight: 16 }}>{children}</T>
    </View>
  );
}

/** Noun phrases on purpose, so nothing has to agree in gender or person with the player's name. */
function verdict(view: MatchView, q: QuestionView): string {
  const r = q.reveal!;
  const attack = view.attack;
  const owner = (f: Faction) => (f === view.you ? 'لك' : lam(name(view, f)));
  if (!attack) {
    const first = r.ranking[0];
    const place = r.ranking.indexOf(view.you);
    const ordinal = ['الأول', 'الثاني', 'الثالث', 'الرابع'][place] ?? '';
    if (view.phase === 'CASTLE_QUESTION') {
      return first === view.you ? 'أنت الأقرب! تبني قلعتك أولاً' : `الأقرب: ${name(view, first)}، وترتيبك ${ordinal} في بناء القلعة`;
    }
    const picks = PICKS[r.ranking.length]?.[place] ?? 0;
    if (first === view.you) return `أنت الأقرب! اختر ${picks === 1 ? 'منطقة' : 'منطقتين'}`;
    return picks > 0 ? `الأقرب: ${name(view, first)}، وترتيبك ${ordinal}: منطقة واحدة` : `الأقرب: ${name(view, first)}، ولا منطقة لك هذه المرة`;
  }
  const land = nodeById(attack.target_node).name_ar;
  if (r.outcome === 'tiebreak') return 'إجابتان صحيحتان! سؤال تقدير حاسم';
  const event = view.events[view.events.length - 1];
  if (r.outcome === 'defender') return `صمد الدفاع في ${land} (+100 ${owner(attack.defender)})`;
  if (attack.siege) return event?.kind === 'tower' ? 'سقط برج! يستمر الحصار' : 'تحطم الحصن! يستمر الحصار';
  if (event?.kind === 'eliminate') return `سقطت قلعة ${FACTION[attack.defender].name}!`;
  if (event?.kind === 'shield_broken') return `تحطم حصن ${land}`;
  return `${land} صارت ${owner(attack.attacker)}`;
}

export function QuestionSheet({ view, send }: { view: MatchView; send: (a: ClientAction) => void }) {
  const q = view.active_question!;
  const left = useCountdown(q.remaining_ms, view);
  const playing = q.participants.includes(view.you);
  const open = q.stage === 'open';
  const answered = q.your_answer !== null;
  const canAnswer = open && playing && !answered && left > 0;
  const r = q.reveal;
  const attack = view.attack;
  const seconds = Math.ceil(left / 1000);

  // One buzz when the result of your own question comes in.
  const buzzed = useRef('');
  useEffect(() => {
    if (!r || !playing || buzzed.current === q.id) return;
    buzzed.current = q.id;
    const good = q.kind === 'mcq' ? q.your_answer === r.correct : r.ranking[0] === view.you;
    buzz(good ? 'good' : 'bad');
  }, [r, q.id]);

  return (
    <View style={[s.scrim, attack && s.scrimDuel]}>
      <Enter style={s.sheet} testID="question-sheet" rise={48} ms={260}>
        <ScrollView contentContainerStyle={{ gap: 10, padding: 14 }} bounces={false}>
          <View style={{ flexDirection: ROW, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            {attack ? (
              <>
                <T size={13} color={C.muted}>{view.territories[attack.target_node - 1].is_castle ? 'حصار' : 'هجوم'}</T>
                <Chip f={attack.attacker}>{name(view, attack.attacker)}</Chip>
                <T size={13} color={C.muted}>على {nodeById(attack.target_node).name_ar}، والمدافع</T>
                <Chip f={attack.defender}>{name(view, attack.defender)}</Chip>
              </>
            ) : (
              <T size={13} color={C.muted}>
                {view.phase === 'CASTLE_QUESTION' ? 'سؤال القلاع: الأقرب يبني قلعته أولاً' : `تحدي الانتزاع ${view.round}: الأقرب يختار أولاً`}
              </T>
            )}
          </View>

          {open && (
            <View style={{ flexDirection: ROW, alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Meter value={left / q.total_ms} color={seconds <= 5 ? C.bad : C.accentDeep} height={8} />
              </View>
              <T size={18} weight="display" color={seconds <= 5 ? C.bad : C.ink} style={{ minWidth: 28 }} center>{seconds}</T>
            </View>
          )}

          <T size={20} weight="heavy" color={C.ink} center testID="question-text" style={{ lineHeight: 32 }}>{q.text}</T>

          {q.hint && open && (
            <T size={15} weight="bold" color={C.accentDeep} center>
              الحكيم: الجواب بين {q.hint[0]} و{q.hint[1]}
            </T>
          )}

          {q.kind === 'mcq' &&
            q.options.map((option, i) => {
              const hidden = q.hidden.includes(i);
              const mine = q.your_answer === i;
              const correct = r && r.correct === i;
              const wrong = r && mine && !correct;
              const pickers = r ? q.participants.filter((f) => r.answers[f]?.value === i) : [];
              return (
                <Pressable
                  key={i}
                  testID={`option-${i}`}
                  accessibilityRole="button"
                  disabled={!canAnswer || hidden}
                  onPress={() => {
                    buzz('tap');
                    send({ type: 'answer', value: i });
                  }}
                  style={({ pressed }) => [s.option, mine && s.optionMine, correct && s.optionGood, wrong && s.optionBad, hidden && { opacity: 0.3, backgroundColor: C.soft }, pressed && canAnswer && { transform: [{ translateY: 2 }] }]}
                >
                  {q.audience && !r && !hidden && <View style={[s.poll, { width: `${q.audience[i]}%`, [PHYSICAL_RIGHT]: 0 }]} />}
                  <View style={{ flexDirection: ROW, alignItems: 'center', gap: 10 }}>
                    <View style={[s.letter, (correct || wrong) && { backgroundColor: C.white }, mine && !r && { backgroundColor: C.navy }]}>
                      <T size={14} weight="heavy" center color={mine && !r ? C.white : C.navy} style={{ lineHeight: 18 }}>{LETTERS[i]}</T>
                    </View>
                    <T size={17} weight="bold" color={correct || wrong ? C.white : C.ink} style={{ flex: 1, textDecorationLine: hidden ? 'line-through' : 'none' }}>{hidden ? option : option}</T>
                    {pickers.map((f) => <Chip key={f} f={f}>{name(view, f)}</Chip>)}
                    {q.audience && !r && !hidden && <T size={13} color={C.muted}>{q.audience[i]}%</T>}
                  </View>
                </Pressable>
              );
            })}

          {q.kind === 'estimate' && canAnswer && <Keypad key={q.id} onSubmit={(value) => send({ type: 'answer', value })} />}

          {q.kind === 'estimate' && r && (
            <View style={{ gap: 6 }}>
              <T size={15} color={C.muted} center>الإجابة الصحيحة</T>
              <T size={34} weight="display" color={C.good} center style={{ writingDirection: 'ltr' }}>{r.correct}</T>
              {r.ranking.map((f, i) => {
                const a = r.answers[f];
                return (
                  <View key={f} style={s.rank}>
                    <T size={16} weight="display" color={C.ink} style={{ width: 20 }} center>{i + 1}</T>
                    <Chip f={f}>{name(view, f)}</Chip>
                    <T size={18} weight="heavy" color={C.ink} style={{ flex: 1, writingDirection: 'ltr' }} center>{a ? a.value : 'لم يجب'}</T>
                    <T size={12} color={C.muted}>{a ? `${(a.elapsed_ms / 1000).toFixed(1)} ث` : ''}</T>
                  </View>
                );
              })}
            </View>
          )}

          {r && (
            <View style={s.verdict}>
              <T size={16} weight="heavy" center testID="verdict">{verdict(view, q)}</T>
            </View>
          )}

          {open && !playing && <T size={14} color={C.muted} center>أنت تشاهد هذه المبارزة</T>}
          {open && playing && answered && (
            <T size={14} color={C.muted} center>
              {q.kind === 'estimate' ? `تقديرك ${q.your_answer}. ` : ''}بانتظار {q.participants.length === 2 ? 'الخصم' : 'الخصوم'}
            </T>
          )}
          {open && playing && !answered && left === 0 && <T size={14} color={C.bad} center>انتهى الوقت</T>}

          {canAnswer && <Tools view={view} q={q} send={send} />}
        </ScrollView>
      </Enter>
    </View>
  );
}

const s = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#101B4FCC', justifyContent: 'flex-end', zIndex: 10 },
  /** In a duel the map behind is zoomed on the land under attack, so it is dimmed less. */
  scrimDuel: { backgroundColor: '#101B4F88' },
  sheet: { ...STICKER, borderBottomWidth: 0, maxHeight: '94%', width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  display: { ...STICKER, borderBottomWidth: 4, flex: 1, backgroundColor: C.soft, borderRadius: 14, justifyContent: 'center', minHeight: 54 },
  key: { ...STICKER, borderBottomWidth: 4, flex: 1, backgroundColor: C.white, borderRadius: 14, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  erase: { flexGrow: 0, flexShrink: 0, flexBasis: 64 },
  option: { ...STICKER, borderBottomWidth: 5, backgroundColor: C.white, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 10, overflow: 'hidden' },
  optionMine: { backgroundColor: C.accent },
  optionGood: { backgroundColor: C.good },
  optionBad: { backgroundColor: C.bad },
  letter: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: C.line, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  poll: { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#3D6BFF40' },
  tool: { ...STICKER, borderBottomWidth: 4, flex: 1, backgroundColor: C.white, borderRadius: 14, paddingVertical: 6, alignItems: 'center', gap: 1 },
  chip: { borderRadius: 8, paddingHorizontal: 8, borderWidth: 1.5, borderColor: C.line },
  rank: { flexDirection: ROW, alignItems: 'center', gap: 10, backgroundColor: C.soft, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 2, borderColor: C.line },
  verdict: { ...STICKER, borderBottomWidth: 4, backgroundColor: C.accent, borderRadius: 14, padding: 8 },
});
