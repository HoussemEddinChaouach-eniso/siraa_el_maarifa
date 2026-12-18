/** The screens talk to a match through this, whether it runs on the phone or on the server. */
import { QUESTION_BANK } from '../data/questions';
import { MatchEngine } from '../engine/engine';
import { makeBots } from '../engine/names';
import type { Profile } from '../engine/progression';
import type { MatchOptions } from '../engine/topics';
import { Rng, randomSeed, uuid } from '../engine/rng';
import { MatchRunner } from '../engine/runner';
import type { Action, BotTier, ClientAction, Mode } from '../engine/types';
import { buildView, type MatchView } from '../engine/view';
import type { ClientMessage, HelloPlayer, PartySize, ServerMessage } from './protocol';

export interface MatchHost {
  send(action: ClientAction): void;
  close(): void;
}

/** Offline play: you and bots (1 to 3 of them), with the same engine the server runs. */
export function createLocalHost(profile: Profile, tier: BotTier, mode: Mode, size: PartySize, onView: (v: MatchView) => void, options?: Partial<MatchOptions>): MatchHost {
  const seed = randomSeed();
  const engine = new MatchEngine(
    {
      match_id: uuid(),
      mode,
      seed,
      bank: QUESTION_BANK,
      options,
      avoid: profile.seen,
      players: [
        { player_id: profile.id, display_name: profile.name, is_bot: false, level: profile.level, powerups: profile.inventory, gold: profile.gold },
        ...makeBots(size - 1, tier, profile.level, new Rng(seed)),
      ],
    },
    Date.now(),
  );
  const runner = new MatchRunner(engine, seed);
  const you = engine.state.players.find((p) => p.player_id === profile.id)!.faction;
  let sent = 0;
  const publish = () => {
    if (engine.state.version === sent) return;
    sent = engine.state.version;
    onView(buildView(engine, you, Date.now()));
  };
  const timer = setInterval(() => {
    runner.tick(Date.now());
    publish();
  }, 100);
  setTimeout(publish, 0);

  return {
    send(action) {
      engine.apply({ ...action, faction: you } as Action, Date.now());
      publish();
    },
    close: () => clearInterval(timer),
  };
}

export const helloFrom = (p: Profile): HelloPlayer => ({
  id: p.id,
  secret: p.secret,
  name: p.name,
  country: p.country,
  level: p.level,
  matches: p.matches,
  winStreak: p.winStreak,
  undefeatedStreak: p.undefeatedStreak,
  powerups: p.inventory,
  gold: p.gold,
});

export interface Connection {
  send(m: ClientMessage): void;
  close(): void;
}

/** One WebSocket to the server; says hello on open. */
export function connect(
  url: string,
  profile: Profile,
  onMessage: (m: ServerMessage) => void,
  onClose: () => void,
  resume = true,
): Connection {
  const ws = new WebSocket(url);
  const queued: ClientMessage[] = [];
  let ready = false;
  let closedByUs = false;
  const raw = (m: ClientMessage) => ws.send(JSON.stringify(m));

  ws.onopen = () => raw({ t: 'hello', player: helloFrom(profile), resume });
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as ServerMessage;
    if (m.t === 'welcome') {
      ready = true;
      if (!m.resumed) queued.splice(0).forEach(raw);
    }
    onMessage(m);
  };
  ws.onclose = () => {
    if (!closedByUs) onClose();
  };

  return {
    send(m) {
      if (ready && ws.readyState === WebSocket.OPEN) raw(m);
      else queued.push(m);
    },
    close() {
      closedByUs = true;
      ws.close();
    },
  };
}
