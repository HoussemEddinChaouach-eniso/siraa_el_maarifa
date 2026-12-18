import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Share as NativeShare, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nodeById } from '../engine/map';
import { applyMatch, roll, spend, type MatchReward, type XpBreakdown } from '../engine/progression';
import { PRICE, TIMING } from '../engine/rules';
import { FACTIONS, type ClientAction, type Faction, type GameEvent } from '../engine/types';
import type { MatchView } from '../engine/view';
import { connect, createLocalHost, type Connection, type MatchHost } from '../game/hosts';
import { SIZES, inviteLink } from '../game/invite';
import type { PartyConfig, PartySize, RoomMember, ServerMessage } from '../game/protocol';
import { useStore } from '../state/profile';
import { Button, Card, Dialog, Gold, Meter, T, times } from '../ui/components';
import { Bot, Copy, Link, Person, Share, Shield, Target, Tower } from '../ui/icons';
import { Breathe, Enter, Float, Pop } from '../ui/motion';
import { MapBoard, SHEET_DELAY_MS, borderingOwned } from '../ui/MapBoard';
import { QuestionSheet, useCountdown } from '../ui/QuestionSheet';
import { C, FACTION, ROW, STICKER } from '../ui/theme';
import { useMotion } from '../ui/useMotion';
import { topicLabel } from '../engine/topics';
import { PartyFacts, PartyForm } from './PartyForm';
import { Results } from './Results';
import { play, type Go, type MatchSource } from './routes';

type Lobby =
  | { stage: 'connecting' }
  | { stage: 'queued'; players: number; size: PartySize; waitMs: number }
  | { stage: 'room'; code: string; members: RoomMember[]; host: boolean; config: PartyConfig; local?: boolean }
  | { stage: 'error'; message: string };

const ERRORS: Record<string, string> = {
  room_not_found: 'لا توجد غرفة بهذا الرمز. تأكد من الرمز أو اطلب رابطاً جديداً من صاحب الغرفة.',
  room_full: 'الغرفة ممتلئة.',
  identity_mismatch: 'تعذر التحقق من هويتك على هذا الخادم.',
};

function useMatch(source: MatchSource) {
  const { profile, settings, setProfile } = useStore();
  const [view, setView] = useState<MatchView | null>(null);
  const [lobby, setLobby] = useState<Lobby>(
    source.kind === 'local' && source.party
      ? {
          stage: 'room',
          code: '',
          members: [{ id: profile.id, name: profile.name }],
          host: true,
          local: true,
          config: { size: source.size, topic: source.options?.topic ?? 'mixed', rounds: source.options?.capture_rounds ?? 7, open: !!source.open },
        }
      : { stage: 'connecting' },
  );
  const [lost, setLost] = useState(false);
  const [serverXp, setServerXp] = useState<XpBreakdown>();
  const [reward, setReward] = useState<MatchReward | null>(null);
  const [attempt, setAttempt] = useState(0);
  const local = useRef<MatchHost | null>(null);
  const remote = useRef<Connection | null>(null);
  const finished = useRef(false);
  const url = source.kind === 'online' ? source.server ?? settings.serverUrl : settings.serverUrl;

  useEffect(() => {
    if (source.kind === 'local') {
      if (source.party) return; // waits in the room until the host presses start
      local.current = createLocalHost(profile, settings.tier, source.mode, source.size, setView);
      return () => local.current?.close();
    }
    const onMessage = (m: ServerMessage) => {
      if (m.t === 'queued') setLobby({ stage: 'queued', players: m.players, size: m.size, waitMs: m.wait_ms });
      else if (m.t === 'room') setLobby({ stage: 'room', code: m.code, members: m.members, host: m.host, config: { size: m.size, topic: m.topic, rounds: m.rounds, open: m.open } });
      else if (m.t === 'welcome' && attempt > 0 && !m.resumed) setLobby({ stage: 'error', message: 'انتهت المباراة أثناء انقطاعك.' }), setView(null);
      else if (m.t === 'state') {
        finished.current = m.view.phase === 'MATCH_COMPLETE';
        if (m.xp) setServerXp(m.xp);
        setView(m.view);
      } else if (m.t === 'error' && ERRORS[m.code]) setLobby({ stage: 'error', message: ERRORS[m.code] });
    };
    const onClose = () => {
      if (finished.current) return;
      setLost(true);
    };
    try {
      remote.current = connect(url, profile, onMessage, onClose);
      if (attempt === 0) remote.current.send(source.start);
    } catch {
      setLost(true);
    }
    return () => remote.current?.close();
  }, [attempt]);

  // Charge one adventure when a match actually begins.
  useEffect(() => {
    if (!view || view.result) return;
    setProfile((p) => {
      if (p.lastPaidMatch === view.match_id) return p;
      const now = Date.now();
      return { ...p, energy: spend(p.energy, now) ?? p.energy, lastPaidMatch: view.match_id };
    });
  }, [view?.match_id]);

  // Keep the inventory and the purse in step with what the match has used or bought.
  const me = view?.players.find((x) => x.faction === view.you);
  const mine = me?.powerups;
  const mineKey = mine ? `${Object.values(mine).join(',')}|${me!.gold}` : '';
  useEffect(() => {
    if (mine) setProfile((p) => ({ ...p, inventory: { ...p.inventory, ...mine }, gold: me!.gold ?? p.gold }));
  }, [mineKey]);

  // Grant the reward once.
  useEffect(() => {
    if (!view?.result || profile.lastRewardedMatch === view.match_id) return;
    if (source.kind === 'online' && !serverXp) return;
    const now = Date.now();
    const compute = (p: typeof profile) => {
      const out = applyMatch(p, view, now, serverXp);
      const friends = [...out.profile.friends];
      if (view.mode === 'FRIENDLY_ROOM') {
        for (const x of view.players) {
          if (!x.is_bot && x.faction !== view.you && !friends.some((f) => f.id === x.player_id)) friends.push({ id: x.player_id, name: x.display_name });
        }
      }
      return { reward: out.reward, profile: { ...out.profile, friends, lastRewardedMatch: view.match_id } };
    };
    setReward(compute(roll(profile, now)).reward);
    setProfile((p) => (p.lastRewardedMatch === view.match_id ? p : compute(p).profile));
  }, [view?.phase, serverXp]);

  return {
    view,
    lobby,
    lost,
    reward,
    url,
    send(action: ClientAction) {
      if (source.kind === 'local') local.current?.send(action);
      else remote.current?.send({ t: 'action', action });
    },
    startRoom() {
      if (lobby.stage === 'room' && lobby.local && source.kind === 'local') {
        const { size, topic, rounds } = lobby.config;
        local.current = createLocalHost(profile, settings.tier, 'FRIENDLY_ROOM', size, setView, { topic, capture_rounds: rounds });
      } else remote.current?.send({ t: 'start_room' });
    },
    /** The host changes the room's settings; guests and a room that is not open yet ignore it. */
    setConfig(patch: Partial<PartyConfig>) {
      if (lobby.stage !== 'room' || !lobby.host) return;
      if (lobby.local) setLobby({ ...lobby, config: { ...lobby.config, ...patch } });
      else remote.current?.send({ t: 'room_config', ...patch });
    },
    reconnect() {
      setLost(false);
      setAttempt((n) => n + 1);
    },
    /** Walking out of a running match counts as a loss for the streaks. */
    abandon() {
      remote.current?.send({ t: 'leave' });
      local.current?.close();
      if (view && !view.result) setProfile((p) => ({ ...p, winStreak: 0, undefeatedStreak: 0 }));
    },
  };
}

function Seat({ faction, name, tag, bot }: { faction: Faction | null; name: string; tag?: string; bot?: boolean }) {
  const f = faction ? FACTION[faction] : null;
  return (
    <View style={[s.seat, !name && { borderStyle: 'dashed', backgroundColor: C.soft }]}>
      <View style={[s.avatar, { backgroundColor: f?.color ?? C.white }]}>{bot ? <Bot color={f?.text ?? C.navy} /> : <Person color={f?.text ?? C.muted} />}</View>
      <View style={{ flex: 1 }}>
        <T size={16} weight="heavy" color={name ? C.ink : C.muted}>{name || 'مقعد فارغ'}</T>
        {tag ? <T size={12} color={C.muted}>{tag}</T> : null}
      </View>
    </View>
  );
}

function LobbyView({
  lobby, onStart, onConfig, onBack, url,
}: { lobby: Lobby; onStart: () => void; onConfig: (patch: Partial<PartyConfig>) => void; onBack: () => void; url: string }) {
  const left = useCountdown(lobby.stage === 'queued' ? lobby.waitMs : 0, lobby);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const link = lobby.stage === 'room' && lobby.code ? inviteLink(url, lobby.code) : '';
  const message = lobby.stage === 'room' ? `انضم إليّ في صراع المعرفة! افتح الرابط: ${link}\nأو أدخل الرمز: ${lobby.code}` : '';

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };
  const share = async () => {
    try {
      await NativeShare.share({ message });
    } catch {
      copy();
    }
  };

  return (
    <ScrollView contentContainerStyle={s.lobby}>
      {lobby.stage === 'connecting' && (
        <Card>
          <T size={24} weight="display" center>جارٍ الاتصال بالخادم</T>
          <T size={12} color={C.muted} center style={{ writingDirection: 'ltr' }}>{url}</T>
        </Card>
      )}
      {lobby.stage === 'queued' && (
        <Card>
          <T size={26} weight="display" center>نبحث عن منافسين</T>
          <T size={64} weight="display" color={C.navy} center style={{ lineHeight: 84 }}>{Math.ceil(left / 1000)}</T>
          <T size={15} weight="bold" center>{lobby.players} من {lobby.size}</T>
          <T size={13} color={C.muted} center>إن لم يكتمل العدد يلتحق لاعبون آليون</T>
        </Card>
      )}
      {lobby.stage === 'room' && (
        <>
          <Card>
            <T size={26} weight="display" center>غرفة اللعب</T>
            <T size={17} weight="heavy" center>{SIZES.find((x) => x.size === lobby.config.size)!.label}</T>
            <PartyFacts config={lobby.config} />
            {lobby.host && editing && <PartyForm value={lobby.config} onChange={onConfig} />}
            {lobby.host && (
              <Button small kind="secondary" label={editing ? 'إخفاء الإعدادات' : 'عدّل الإعدادات'} testID="edit-party" onPress={() => setEditing((e) => !e)} />
            )}
            <T size={12} color={C.muted} center>كل لاعب يلعب لنفسه والمركز الأول يفوز</T>
          </Card>

          <Card style={{ gap: 8 }}>
            {Array.from({ length: lobby.config.size }, (_, i) => {
              const m = lobby.members[i];
              return <Seat key={i} faction={FACTIONS[i]} name={m?.name ?? ''} tag={m ? (i === 0 ? 'صاحب الغرفة' : 'انضم') : 'يملؤه لاعب آلي إن بقي فارغاً'} />;
            })}
          </Card>

          {lobby.code ? (
            <Card>
              <View style={{ flexDirection: ROW, alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                <Link />
                <T size={15} weight="heavy">رابط الدعوة</T>
              </View>
              <T size={44} weight="display" center selectable testID="room-code" style={{ writingDirection: 'ltr', letterSpacing: 6, lineHeight: 60 }}>{lobby.code}</T>
              <View style={s.link}>
                <T size={12} color={C.muted} selectable testID="room-link" style={{ writingDirection: 'ltr', textAlign: 'left' }}>{link}</T>
              </View>
              <View style={{ flexDirection: ROW, gap: 10 }}>
                <Button small kind="secondary" label={copied ? 'تم النسخ' : 'انسخ الرابط'} icon={<Copy size={18} />} onPress={copy} style={{ flex: 1 }} />
                <Button small label="شارك" icon={<Share size={18} />} onPress={share} style={{ flex: 1 }} />
              </View>
              <T size={12} color={C.muted} center>من يفتح الرابط أو يكتب الرمز في «مع الأصدقاء» ينضم إلى غرفتك</T>
            </Card>
          ) : (
            <Card>
              <T size={13} color={C.muted} center>
                هذه المعاينة تعمل دون خادم، فتُملأ المقاعد بلاعبين آليين. في التطبيق مع الخادم تحصل على رابط دعوة ورمز لأصدقائك.
              </T>
            </Card>
          )}

          {lobby.host ? (
            <Button
              label="ابدأ المباراة"
              sub={lobby.members.length < lobby.config.size ? `${botsFill(lobby.config.size - lobby.members.length)} المقاعد الفارغة` : 'كل المقاعد ممتلئة'}
              onPress={onStart}
            />
          ) : (
            <T size={15} weight="bold" center>ننتظر صاحب الغرفة ليبدأ</T>
          )}
        </>
      )}
      {lobby.stage === 'error' && (
        <Card>
          <T size={18} weight="heavy" center>{lobby.message}</T>
        </Card>
      )}
      <Button kind="secondary" label="رجوع" onPress={onBack} />
    </ScrollView>
  );
}

/** How a player's score just moved, so a captured land or a fallen tower is felt, not only read. */
function useDelta(score: number) {
  const prev = useRef(score);
  const [delta, setDelta] = useState<{ n: number; id: number } | null>(null);
  useEffect(() => {
    if (score === prev.current) return;
    setDelta({ n: score - prev.current, id: Date.now() });
    prev.current = score;
    const t = setTimeout(() => setDelta(null), 1600);
    return () => clearTimeout(t);
  }, [score]);
  return delta;
}

function Banner({ view, f }: { view: MatchView; f: Faction }) {
  const p = view.players.find((x) => x.faction === f)!;
  const busy = view.active_question ? view.active_question.participants.includes(f) : view.active_faction === f;
  const lands = view.territories.filter((t) => t.owner_faction === f).length;
  const delta = useDelta(p.score);
  const fg = FACTION[f].text;
  return (
    <View
      style={[s.banner, { backgroundColor: FACTION[f].color }, busy && s.bannerOn, p.eliminated && { opacity: 0.4 }]}
      accessibilityLabel={`${p.display_name}، ${FACTION[f].name}، ${p.score} نقطة، ${p.castle_hp} أبراج، ${lands} أراضٍ`}
    >
      <Breathe radius={14} on={busy && !p.eliminated && view.phase !== 'MATCH_COMPLETE'} />
      <View style={{ flexDirection: ROW, alignItems: 'center', gap: 3, paddingHorizontal: 4, maxWidth: '100%', overflow: 'hidden' }}>
        {f !== view.you && p.is_bot && <Bot size={12} color={fg} />}
        <T size={12} weight="heavy" color={fg} center numberOfLines={1} style={{ lineHeight: 16, flexShrink: 1 }}>
          {f === view.you ? 'أنت' : p.display_name}
        </T>
      </View>
      <T size={22} weight="display" color={fg} center testID={`score-${f}`} style={{ lineHeight: 28 }}>{p.score}</T>
      <View style={{ flexDirection: ROW, gap: 6, alignItems: 'center' }}>
        <View style={{ flexDirection: ROW, gap: 2 }}>
          {[0, 1, 2].map((i) => <Tower key={i} size={12} color={fg} lit={i < p.castle_hp} />)}
        </View>
        <View style={{ flexDirection: ROW, gap: 3, alignItems: 'center' }}>
          <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: fg, opacity: 0.85 }} />
          <T size={12} weight="heavy" color={fg} style={{ lineHeight: 15 }}>{lands}</T>
        </View>
      </View>
      {delta && (
        <Float key={delta.id} tone={delta.n > 0 ? 'good' : 'bad'}>
          <T size={12} weight="heavy" color={C.white} style={{ lineHeight: 16 }}>{`\u200E${delta.n > 0 ? '+' : '-'}${Math.abs(delta.n)}`}</T>
        </Float>
      )}
    </View>
  );
}

function describe(e: GameEvent): string {
  const actor = FACTION[e.actor].name;
  const target = e.target ? FACTION[e.target].name : '';
  const land = e.node_id ? nodeById(e.node_id).name_ar : '';
  switch (e.kind) {
    case 'castle': return `${actor} بنى قلعته في ${land}`;
    case 'claim': return `${actor} ضمّ ${land}`;
    case 'capture': return `${actor} انتزع ${land} من ${target}`;
    case 'defend': return `${actor} صدّ هجوم ${target} على ${land}`;
    case 'tower': return `${actor} دمّر برجاً من قلعة ${target}`;
    case 'shield_broken': return `${actor} حطّم حصن ${land}`;
    case 'eliminate': return `${actor} أسقط قلعة ${target} وورث أراضيه`;
    case 'fortify': return `${actor} حصّن ${land}`;
    case 'targeting': return `${actor} استعمل التهديف على ${land}`;
  }
}

function headline(view: MatchView): string {
  const who = view.active_faction ? FACTION[view.active_faction].name : '';
  switch (view.phase) {
    case 'LOBBY_MATCHMAKING': return 'استعد';
    case 'CASTLE_QUESTION': return 'سؤال القلاع: الأقرب يبني أولاً';
    case 'CASTLE_DRAFT': return view.active_faction === view.you ? 'دورك في بناء قلعتك' : `${who} يختار موقع قلعته`;
    case 'CAPTURE_QUESTION': return `الانتزاع: التحدي ${view.round} من ${view.options.capture_rounds}`;
    case 'CAPTURE_DRAFT': return view.active_faction === view.you ? 'دورك في اختيار منطقة' : `${who} يختار منطقة`;
    case 'BATTLE_TARGET_SELECT':
      return `الجولة ${view.round} من 3، ${view.active_faction === view.you ? 'دورك في الهجوم' : `هجوم ${who}`}`;
    case 'MATCH_COMPLETE': return 'انتهت المغامرة';
    default: return `الجولة ${view.round} من 3`;
  }
}

function Board({ view, send }: { view: MatchView; send: (a: ClientAction) => void }) {
  const [tool, setTool] = useState<'targeting' | 'fortify' | null>(null);
  const left = useCountdown(view.phase_remaining_ms, view);
  const myTurn = view.active_faction === view.you && !view.active_question;
  const attacking = myTurn && view.phase === 'BATTLE_TARGET_SELECT';
  const castling = myTurn && view.phase === 'CASTLE_DRAFT';
  const drafting = castling || (myTurn && view.phase === 'CAPTURE_DRAFT');

  useEffect(() => setTool(null), [view.phase, view.turn_index, view.round]);

  const choices =
    tool === 'fortify' ? view.fortify_choices : tool === 'targeting' ? [...view.choices, ...view.targeting_choices] : view.choices;
  const owned = view.territories.filter((t) => t.owner_faction === view.you).map((t) => t.node_id);
  const from = attacking && tool !== 'fortify' ? borderingOwned(owned, view.choices) : [];
  const recent = view.events.slice(-4).reverse();
  const total = view.phase === 'CASTLE_DRAFT' ? TIMING.castlePick : view.phase === 'CAPTURE_DRAFT' ? TIMING.draftPick : TIMING.targetSelect;
  const picksLeft = view.draft_queue.filter((f) => f === view.you).length;
  const me = view.players.find((p) => p.faction === view.you)!;
  const home = me.castle_node_id ? nodeById(me.castle_node_id).name_ar : null;
  const has = (id: 'targeting_tool' | 'fortify') => (me.powerups[id] ?? 0) > 0;

  const select = (id: number) => {
    if (view.phase === 'CAPTURE_DRAFT' || view.phase === 'CASTLE_DRAFT') send({ type: 'pick', node_id: id });
    else if (tool === 'fortify') {
      send({ type: 'fortify', node_id: id, buy: !has('fortify') });
      setTool(null);
    } else send({ type: 'attack', node_id: id, use_targeting: tool === 'targeting', buy: tool === 'targeting' && !has('targeting_tool') });
  };

  const toggle = (id: 'targeting' | 'fortify') => {
    const power = id === 'targeting' ? 'targeting_tool' : 'fortify';
    const count = me.powerups[power] ?? 0;
    const available = (id === 'targeting' ? view.targeting_choices : view.fortify_choices).length > 0;
    return (
      <Pressable
        testID={`tool-${id}`}
        accessibilityRole="button"
        accessibilityState={{ selected: tool === id, disabled: !available }}
        disabled={!available}
        onPress={() => setTool(tool === id ? null : id)}
        style={[s.toggle, tool === id && { backgroundColor: C.accent }, !available && { opacity: 0.45 }]}
      >
        {id === 'targeting' ? <Target size={18} /> : <Shield size={18} />}
        <T size={13} weight="heavy">{id === 'targeting' ? 'التهديف' : 'بناء حصن'}</T>
        {count > 0 ? <T size={12} weight="heavy">{times(count)}</T> : <Gold amount={PRICE[power]} size={12} />}
      </Pressable>
    );
  };

  return (
    <>
      <View style={{ flexDirection: ROW, gap: 6, paddingHorizontal: 10 }}>
        {view.players.map((p) => <Banner key={p.faction} view={view} f={p.faction} />)}
      </View>
      <View style={s.headline}>
        <Enter key={headline(view)} rise={6} ms={220}>
          <T size={15} weight="heavy" center testID="headline">{headline(view)}</T>
        </Enter>
      </View>

      <View style={{ paddingHorizontal: 10 }}>
        <MapBoard territories={view.territories} choices={choices} highlight={view.attack?.target_node ?? null} from={from} castle={castling} onSelect={select} />
      </View>

      <View style={s.dock}>
        {(drafting || attacking) && (
          <>
            <View style={{ flexDirection: ROW, alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Meter value={left / total} height={12} />
              </View>
              <T size={14} weight="heavy">{Math.ceil(left / 1000)}</T>
            </View>
            <T size={13} weight="heavy" center>
              {castling
                ? 'اختر موقع قلعتك: أرض مضيئة بعيدة عن القلاع الأخرى'
                : drafting
                ? `اختر أرضاً مضيئة تجاور أراضيك (بقي لك ${picksLeft})`
                : tool === 'fortify'
                  ? 'اختر منطقة من مناطقك لتحصينها'
                  : 'اختر منطقة خصم مضيئة للهجوم'}
            </T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, flexDirection: ROW }}>
              {choices.map((id) => {
                const t = view.territories[id - 1];
                return (
                  <Pressable key={id} testID={`chip-${id}`} accessibilityRole="button" onPress={() => select(id)} style={s.chip}>
                    {t.owner_faction && <View style={[s.chipDot, { backgroundColor: FACTION[t.owner_faction].color }]} />}
                    <T size={12} weight="heavy">{nodeById(id).name_ar}</T>
                    <T size={12} color={C.muted}>{castling ? `${nodeById(id).neighbors.length} جيران` : t.is_castle ? 'قلعة' : t.points}</T>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}
        {attacking && (
          <View style={{ flexDirection: ROW, gap: 8 }}>
            {toggle('targeting')}
            {toggle('fortify')}
          </View>
        )}
        {!drafting && !attacking && (
          <T size={14} weight="bold" color={C.muted} center>
            {home ? `قلعتك في ${home}` : view.phase === 'CASTLE_QUESTION' ? 'الأقرب في التقدير يبني قلعته أولاً' : 'بعد قليل تُبنى قلعتك'}
          </T>
        )}
      </View>

      {/* The whole map is always on screen, so what just happened is also written out. */}
      <View style={s.feed} testID="feed">
        {recent.length === 0 ? (
          <T size={13} color={C.muted} center>هنا يظهر ما يحدث في المباراة</T>
        ) : (
          recent.map((e, i) => (
            <Enter key={view.events.length - i} rise={6} ms={220} style={s.feedRow}>
              <View style={[s.feedDot, { backgroundColor: FACTION[e.actor].color }]} />
              <T size={13} weight={i === 0 ? 'heavy' : 'bold'} color={i === 0 ? C.ink : C.muted} numberOfLines={1} style={{ flex: 1 }}>
                {describe(e)}
              </T>
            </Enter>
          ))
        )}
      </View>

      {view.phase === 'LOBBY_MATCHMAKING' && (
        <View style={s.intro} pointerEvents="none">
          <Pop>
            <View style={[s.introCard, { backgroundColor: FACTION[view.you].color }]}>
              <T size={32} weight="display" color={FACTION[view.you].text} center>أنت {FACTION[view.you].name}</T>
              <T size={15} weight="heavy" color={FACTION[view.you].text} center>الأقرب في سؤال التقدير يبني قلعته أولاً</T>
              {view.options.topic !== 'mixed' && (
                <T size={13} weight="bold" color={FACTION[view.you].text} center>موضوع المباراة: {topicLabel(view.options.topic)}</T>
              )}
              <View style={s.rivals}>
                {view.players.filter((x) => x.faction !== view.you).map((x) => (
                  <View key={x.faction} style={s.rival}>
                    <View style={[s.chipDot, { backgroundColor: FACTION[x.faction].color }]} />
                    <T size={13} weight="heavy" numberOfLines={1}>{x.display_name}</T>
                  </View>
                ))}
              </View>
            </View>
          </Pop>
        </View>
      )}
    </>
  );
}

/** "يملأ لاعب آلي" / "يملأ لاعبان آليان" / "يملأ 3 لاعبين آليين". */
const botsFill = (n: number) => (n === 1 ? 'يملأ لاعب آلي' : n === 2 ? 'يملأ لاعبان آليان' : `يملأ ${n} لاعبين آليين`);

/** A duel opens on a close-up of the land under attack: the question waits until the map camera has arrived. */
function useSheetReady(view: MatchView | null, motion: boolean) {
  const target = view?.attack?.target_node ?? null;
  const [arrived, setArrived] = useState<number | null>(null);
  useEffect(() => {
    if (target === null) return setArrived(null);
    if (!motion) return setArrived(target);
    const id = setTimeout(() => setArrived(target), SHEET_DELAY_MS);
    return () => clearTimeout(id);
  }, [target, motion]);
  return target === null || arrived === target;
}

export function MatchScreen({ source, go }: { source: MatchSource; go: Go }) {
  const { view, lobby, lost, reward, url, send, startRoom, setConfig, reconnect, abandon } = useMatch(source);
  const inset = useSafeAreaInsets();
  const [confirm, setConfirm] = useState(false);
  const running = !!view && !view.result;
  const sheetReady = useSheetReady(view, useMotion());

  const home = () => go({ name: 'home' });
  const exit = () => {
    abandon();
    home();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (running) setConfirm(true);
      else exit();
      return true;
    });
    return () => sub.remove();
  }, [running]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: inset.top + 4, paddingBottom: inset.bottom }}>
      <View style={s.column}>
        {view ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => setConfirm(true)} style={s.quit}>
              <T size={13} weight="bold" color={C.muted}>انسحاب</T>
            </Pressable>
            <Board view={view} send={send} />
            {view.active_question && sheetReady && <QuestionSheet view={view} send={send} />}
            {view.result && (
              <Results
                view={view}
                reward={reward}
                onHome={home}
                onAgain={source.kind === 'local' ? () => play(go, source) : null}
              />
            )}
          </>
        ) : (
          <LobbyView lobby={lobby} onStart={startRoom} onConfig={setConfig} onBack={exit} url={url} />
        )}
      </View>

      {confirm && running && (
        <Dialog>
          <T size={24} weight="display" center>تنسحب من المغامرة؟</T>
          <T size={14} color={C.muted} center>لن تسترجع المغامرة المصروفة، وتنقطع سلاسل فوزك.</T>
          <Button label="أكمل اللعب" onPress={() => setConfirm(false)} />
          <Button kind="danger" label="انسحب" onPress={exit} />
        </Dialog>
      )}

      {lost && (
        <Dialog>
          <T size={24} weight="display" center>تعذر الاتصال بالخادم</T>
          <T size={13} color={C.muted} center style={{ writingDirection: 'ltr' }}>{url}</T>
          <T size={14} center>تأكد أن الخادم يعمل وأن العنوان في الإعدادات صحيح.</T>
          <Button label="حاول مجدداً" onPress={view ? reconnect : () => play(go, source)} />
          <Button kind="secondary" label="خروج" onPress={exit} />
        </Dialog>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  column: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' },
  quit: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 2 },
  banner: { ...STICKER, borderBottomWidth: 4, flex: 1, borderRadius: 14, alignItems: 'center', paddingVertical: 3, minHeight: 66 },
  bannerOn: { borderColor: C.navy, transform: [{ translateY: -3 }], borderWidth: 3.5, borderBottomWidth: 7 },
  headline: { ...STICKER, borderBottomWidth: 4, alignSelf: 'center', backgroundColor: C.white, borderRadius: 16, paddingHorizontal: 16, marginVertical: 6 },
  feed: { ...STICKER, borderBottomWidth: 4, flexGrow: 1, flexShrink: 1, minHeight: 0, maxHeight: 150, overflow: 'hidden', marginHorizontal: 12, marginBottom: 6, backgroundColor: C.white, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, gap: 2, justifyContent: 'center' },
  dock: { minHeight: 90, paddingHorizontal: 12, paddingVertical: 8, gap: 6, justifyContent: 'center' },
  toggle: { ...STICKER, borderBottomWidth: 4, flex: 1, flexDirection: ROW, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: C.white, borderRadius: 14, paddingVertical: 6 },
  chip: { ...STICKER, borderBottomWidth: 3, flexDirection: ROW, alignItems: 'center', gap: 6, backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 2 },
  chipDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: C.navy },
  feedRow: { flexDirection: ROW, alignItems: 'center', gap: 8 },
  feedDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: C.navy },
  rivals: { flexDirection: ROW, flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 6 },
  rival: { flexDirection: ROW, alignItems: 'center', gap: 6, backgroundColor: C.white, borderRadius: 12, borderWidth: 2, borderColor: C.line, paddingHorizontal: 10, paddingVertical: 1 },
  intro: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  introCard: { ...STICKER, borderRadius: 24, paddingHorizontal: 34, paddingVertical: 16 },
  lobby: { padding: 16, gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center', flexGrow: 1, justifyContent: 'center' },
  seat: { ...STICKER, borderBottomWidth: 4, flexDirection: ROW, alignItems: 'center', gap: 10, backgroundColor: C.white, borderRadius: 16, padding: 8 },
  avatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  link: { backgroundColor: C.soft, borderRadius: 12, borderWidth: 2, borderColor: C.line, padding: 8 },
});
