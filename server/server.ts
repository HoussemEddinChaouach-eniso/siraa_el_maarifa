/** Authoritative match server: matchmaking, private rooms, bot backfill and leaderboards. */
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { QUESTION_BANK } from '../src/data/questions';
import { MatchEngine } from '../src/engine/engine';
import { makeBots } from '../src/engine/names';
import { computeXp, xpInputFor, type XpBreakdown } from '../src/engine/progression';
import { Rng, uuid } from '../src/engine/rng';
import { TIMING } from '../src/engine/rules';
import { MatchRunner } from '../src/engine/runner';
import { MAP_NODES } from '../src/engine/map';
import type { Action, ClientAction, Faction, Mode, PlayerSetup } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { CODE_ALPHABET } from '../src/game/invite';
import { sanitizeOptions } from '../src/engine/topics';
import type { ClientMessage, HelloPlayer, OpenRoom, PartyConfig, PartySize, ServerMessage } from '../src/game/protocol';
import { hasWebBuild, staticHandler } from './static';
import { Store } from './store';

export interface ServerOptions {
  port: number;
  dataFile: string;
  matchmakingMs?: number;
  /** Multiplies match time, so tests can play a full match in seconds. */
  clockScale?: number;
  /** Folder with the web build of the game (an index.html). When it exists the server serves the game too. */
  webDir?: string;
}

interface Session {
  ws: WebSocket;
  player?: HelloPlayer;
  match?: LiveMatch;
  room?: Room;
}

interface Room extends PartyConfig {
  code: string;
  members: Session[];
}

interface Seat {
  player: HelloPlayer;
  session: Session | null;
}

interface LiveMatch {
  runner: MatchRunner;
  seats: Map<Faction, Seat>;
  sent: number;
  xp?: Map<Faction, XpBreakdown>;
}

const int = (v: unknown, max: number) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v as number))) : 0);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const size = (v: unknown, fallback: PartySize = 3): PartySize => (v === 2 || v === 3 || v === 4 ? v : fallback);

/** A room's settings from a client message, each coerced into range; anything left out keeps its current value. */
function partyOf(m: Partial<PartyConfig>, base: PartyConfig): PartyConfig {
  const o = sanitizeOptions({ topic: m.topic ?? base.topic, capture_rounds: m.rounds ?? base.rounds });
  return { size: size(m.size, base.size), topic: o.topic, rounds: o.capture_rounds, open: typeof m.open === 'boolean' ? m.open : base.open };
}

/** What a friend sees when they open an invitation link in a browser. */
function landing(code: string, server: string): string {
  const app = `saraa://join/${code}?server=${encodeURIComponent(server)}`;
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>دعوة إلى صراع المعرفة</title><body style="font-family:system-ui,sans-serif;background:#1B2A6B;color:#fff;text-align:center;padding:40px 20px"><h1>صراع المعرفة</h1><p>دعاك صديقك إلى غرفة لعب</p><p style="font-size:54px;letter-spacing:8px;margin:12px 0;direction:ltr">${code}</p><p><a href="${app}" style="display:inline-block;background:#FFC72C;color:#1B2A6B;font-weight:700;padding:14px 28px;border-radius:14px;text-decoration:none">افتح اللعبة</a></p><p style="opacity:.8">إن لم تُفتح اللعبة، افتحها يدوياً واختر «العب مع الأصدقاء» ثم أدخل الرمز.</p></body></html>`;
}

/** Clients are not trusted: coerce everything they declare into range. */
function sanitize(p: any): HelloPlayer | null {
  const id = text(p?.id, 64);
  const secret = text(p?.secret, 64);
  if (!id || secret.length < 8 || id.startsWith('bot-')) return null;
  return {
    id,
    secret,
    name: text(p.name, 20) || 'لاعب',
    country: text(p.country, 2).toUpperCase() || 'TN',
    level: Math.max(1, int(p.level, 100)),
    gold: int(p.gold, 1_000_000),
    matches: int(p.matches, 1_000_000),
    winStreak: int(p.winStreak, 10_000),
    undefeatedStreak: int(p.undefeatedStreak, 10_000),
    powerups: {
      fifty_fifty: int(p.powerups?.fifty_fifty, 99),
      ask_audience: int(p.powerups?.ask_audience, 99),
      targeting_tool: int(p.powerups?.targeting_tool, 99),
      fortify: int(p.powerups?.fortify, 99),
      time_freeze: int(p.powerups?.time_freeze, 99),
    },
  };
}

function toAction(a: any, faction: Faction): Action | null {
  switch (a?.type) {
    case 'answer':
      return typeof a.value === 'number' ? { type: 'answer', faction, value: a.value } : null;
    case 'pick':
    case 'fortify':
      return Number.isInteger(a.node_id) && a.node_id >= 1 && a.node_id <= MAP_NODES.length ? { type: a.type, faction, node_id: a.node_id, buy: a.buy === true } : null;
    case 'attack':
      return Number.isInteger(a.node_id) && a.node_id >= 1 && a.node_id <= MAP_NODES.length
        ? { type: 'attack', faction, node_id: a.node_id, use_targeting: a.use_targeting === true, buy: a.buy === true }
        : null;
    case 'powerup':
      return ['fifty_fifty', 'ask_audience', 'time_freeze'].includes(a.powerup) ? { type: 'powerup', faction, powerup: a.powerup, buy: a.buy === true } : null;
    default:
      return null;
  }
}

export function startServer(opts: ServerOptions) {
  const store = new Store(opts.dataFile);
  const matchmakingMs = opts.matchmakingMs ?? TIMING.matchmaking;
  const scale = opts.clockScale ?? 1;
  const epoch = Date.now();
  const clock = () => epoch + (Date.now() - epoch) * scale;

  const sessions = new Set<Session>();
  const rooms = new Map<string, Room>();
  const matches = new Set<LiveMatch>();
  /** One waiting line per mode and party size, so a 1v1 never waits behind a four-player match. */
  interface Line {
    mode: Mode;
    size: PartySize;
    waiting: Session[];
    timer?: NodeJS.Timeout;
  }
  const lines = new Map<string, Line>();
  const lineOf = (s: Session) => [...lines.values()].find((l) => l.waiting.includes(s));

  const send = (s: Session, m: ServerMessage) => {
    if (s.ws.readyState === WebSocket.OPEN) s.ws.send(JSON.stringify(m));
  };

  const sendState = (match: LiveMatch, faction: Faction) => {
    const seat = match.seats.get(faction);
    if (seat?.session) {
      send(seat.session, { t: 'state', view: buildView(match.runner.engine, faction, clock()), xp: match.xp?.get(faction) });
    }
  };

  function startMatch(humans: Session[], mode: Mode, seats: PartySize, party?: PartyConfig) {
    const seed = randomInt(1, 2 ** 31);
    const level = Math.round(humans.reduce((a, s) => a + s.player!.level, 0) / humans.length);
    const players: PlayerSetup[] = [
      ...humans.map((s) => ({
        player_id: s.player!.id,
        display_name: s.player!.name,
        is_bot: false,
        level: s.player!.level,
        powerups: s.player!.powerups,
        gold: s.player!.gold,
      })),
      ...makeBots(seats - humans.length, 'medium', level, new Rng(seed)),
    ];
    const engine = new MatchEngine({ match_id: uuid(), mode, players, bank: QUESTION_BANK, seed, options: party && { topic: party.topic, capture_rounds: party.rounds } }, clock());
    const match: LiveMatch = { runner: new MatchRunner(engine, seed), seats: new Map(), sent: 0 };
    for (const s of humans) {
      const faction = engine.state.players.find((p) => p.player_id === s.player!.id)!.faction;
      match.seats.set(faction, { player: s.player!, session: s });
      s.match = match;
      s.room = undefined;
    }
    matches.add(match);
  }

  function flushLine(key: string) {
    const line = lines.get(key);
    if (!line) return;
    clearTimeout(line.timer);
    line.timer = undefined;
    const group = line.waiting.splice(0, line.size);
    if (group.length) startMatch(group, line.mode, line.size);
    if (line.waiting.length) line.timer = setTimeout(() => flushLine(key), matchmakingMs);
    else lines.delete(key);
  }

  function dropFromQueue(s: Session) {
    const line = lineOf(s);
    if (!line) return;
    line.waiting = line.waiting.filter((x) => x !== s);
    if (!line.waiting.length) {
      clearTimeout(line.timer);
      lines.delete(`${line.mode}:${line.size}`);
    }
  }

  function leaveRoom(s: Session) {
    const room = s.room;
    if (!room) return;
    s.room = undefined;
    room.members = room.members.filter((m) => m !== s);
    if (!room.members.length) rooms.delete(room.code);
    else announceRoom(room);
  }

  function announceRoom(room: Room) {
    const members = room.members.map((m) => ({ id: m.player!.id, name: m.player!.name }));
    room.members.forEach((m, i) => send(m, { t: 'room', code: room.code, members, host: i === 0, size: room.size, topic: room.topic, rounds: room.rounds, open: room.open }));
  }

  /** Hand the seat to a bot. A disconnect can be resumed; leaving on purpose cannot. */
  function release(s: Session, forfeit: boolean) {
    const match = s.match;
    if (!match) return;
    s.match = undefined;
    for (const [faction, seat] of match.seats) {
      if (seat.session !== s) continue;
      seat.session = null;
      const p = match.runner.engine.player(faction);
      p.is_bot = true;
      p.bot_tier = 'medium';
      if (forfeit) match.seats.delete(faction);
    }
  }

  function resume(s: Session): boolean {
    for (const match of matches) {
      for (const [faction, seat] of match.seats) {
        if (seat.player.id !== s.player!.id) continue;
        if (seat.session && seat.session !== s) release(seat.session, false);
        seat.session = s;
        s.match = match;
        match.runner.engine.player(faction).is_bot = false;
        sendState(match, faction);
        return true;
      }
    }
    return false;
  }

  const busy = (s: Session) => !!s.match || !!s.room || !!lineOf(s);

  function handle(s: Session, m: ClientMessage) {
    if (m.t === 'hello') {
      if (s.player) return;
      const player = sanitize(m.player);
      if (!player) return send(s, { t: 'error', code: 'bad_hello' });
      if (!store.claim(player)) return send(s, { t: 'error', code: 'identity_mismatch' });
      s.player = player;
      const resumable = m.resume !== false && [...matches].some((x) => [...x.seats.values()].some((seat) => seat.player.id === player.id));
      send(s, { t: 'welcome', resumed: resumable });
      if (resumable) resume(s);
      return;
    }
    if (!s.player) return send(s, { t: 'error', code: 'say_hello_first' });

    switch (m.t) {
      case 'queue': {
        if (busy(s) || [...lines.values()].some((l) => l.waiting.some((q) => q.player!.id === s.player!.id))) return;
        const mode: Mode = m.mode === 'WEEKLY_CHALLENGE' ? 'WEEKLY_CHALLENGE' : 'STANDARD_ADVENTURE';
        const seats = size(m.size);
        const key = `${mode}:${seats}`;
        const line = lines.get(key) ?? { mode, size: seats, waiting: [] };
        lines.set(key, line);
        line.waiting.push(s);
        for (const q of line.waiting) send(q, { t: 'queued', players: line.waiting.length, size: seats, wait_ms: matchmakingMs });
        if (line.waiting.length >= seats) flushLine(key);
        else line.timer ??= setTimeout(() => flushLine(key), matchmakingMs);
        return;
      }
      case 'create_room': {
        if (busy(s)) return;
        let code = '';
        do {
          code = Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
        } while (rooms.has(code));
        const room: Room = { code, ...partyOf(m, { size: 3, topic: 'mixed', rounds: 7, open: false }), members: [s] };
        rooms.set(code, room);
        s.room = room;
        return announceRoom(room);
      }
      case 'join_room': {
        if (busy(s)) return;
        const room = rooms.get(text(m.code, 8).toUpperCase());
        if (!room) return send(s, { t: 'error', code: 'room_not_found' });
        if (room.members.length >= room.size) return send(s, { t: 'error', code: 'room_full' });
        if (room.members.some((x) => x.player!.id === s.player!.id)) return;
        room.members.push(s);
        s.room = room;
        return announceRoom(room);
      }
      case 'room_size': {
        const room = s.room;
        if (!room || room.members[0] !== s) return;
        const next = size(m.size, room.size);
        if (next < room.members.length) return send(s, { t: 'error', code: 'room_too_small' });
        room.size = next;
        return announceRoom(room);
      }
      case 'room_config': {
        const room = s.room;
        if (!room || room.members[0] !== s) return;
        const next = partyOf(m, room);
        if (next.size < room.members.length) return send(s, { t: 'error', code: 'room_too_small' });
        Object.assign(room, next);
        return announceRoom(room);
      }
      case 'list_rooms': {
        const list: OpenRoom[] = [...rooms.values()]
          .filter((r) => r.open && r.members.length < r.size)
          .slice(-30)
          .reverse()
          .map((r) => ({ code: r.code, host: r.members[0].player!.name, size: r.size, players: r.members.length, topic: r.topic, rounds: r.rounds }));
        return send(s, { t: 'rooms', rooms: list });
      }
      case 'start_room': {
        const room = s.room;
        if (!room || room.members[0] !== s) return;
        rooms.delete(room.code);
        return startMatch(room.members, 'FRIENDLY_ROOM', room.size, room);
      }
      case 'action': {
        const match = s.match;
        if (!match) return;
        const seat = [...match.seats].find(([, v]) => v.session === s);
        if (!seat) return;
        const action = toAction(m.action as ClientAction, seat[0]);
        if (!action) return send(s, { t: 'error', code: 'bad_action' });
        const error = match.runner.engine.apply(action, clock());
        if (error) send(s, { t: 'error', code: error });
        return;
      }
      case 'leave':
        dropFromQueue(s);
        leaveRoom(s);
        return release(s, true);
      case 'leaderboard': {
        const friends = Array.isArray(m.friends) ? m.friends.slice(0, 200).map((f) => text(f, 64)) : [];
        const period = m.period === 'alltime' ? 'alltime' : 'weekly';
        const board = (['personal', 'friends', 'national', 'global'] as const).includes(m.board) ? m.board : 'global';
        return send(s, { t: 'leaderboard', board, period, friendCount: friends.length, rows: store.board(s.player.id, board, period, friends, Date.now()) });
      }
    }
  }

  function finish(match: LiveMatch) {
    match.xp = new Map();
    const engine = match.runner.engine;
    for (const [faction, seat] of match.seats) {
      if (!seat.session) continue; // left the match: no reward
      const view = buildView(engine, faction, clock());
      const xp = computeXp(xpInputFor(view, seat.player));
      match.xp.set(faction, xp);
      store.record(seat.player.id, xp.total, xp.base, Date.now());
      seat.player.matches++;
      seat.player.winStreak = xp.newWinStreak;
      seat.player.undefeatedStreak = xp.newUndefeated;
    }
  }

  const loop = setInterval(() => {
    for (const match of matches) {
      const engine = match.runner.engine;
      match.runner.tick(clock());
      if (engine.state.version === match.sent) continue;
      match.sent = engine.state.version;
      const done = engine.state.phase === 'MATCH_COMPLETE';
      if (done) finish(match);
      for (const faction of match.seats.keys()) sendState(match, faction);
      if (done) {
        for (const seat of match.seats.values()) if (seat.session) seat.session.match = undefined;
        matches.delete(match);
      }
    }
  }, 50);
  const saver = setInterval(() => store.flush(), 5_000);

  const web = hasWebBuild(opts.webDir) ? staticHandler(opts.webDir) : null;
  const http = createServer((req, res) => {
    const path = (req.url ?? '/').split(/[?#]/)[0];
    if (path === '/healthz') {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
      return;
    }
    // With a web build, links like /j/CODE open the game itself, which reads the code from the address.
    if (web?.(req, res, path)) return;
    const code = req.url?.match(/^\/j\/([A-Za-z0-9]{5})(?:[/?#].*)?$/)?.[1]?.toUpperCase();
    if (!code) {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('صراع المعرفة');
      return;
    }
    const secure = req.headers['x-forwarded-proto'] === 'https';
    const host = String(req.headers.host ?? 'localhost').replace(/[^A-Za-z0-9.:\-\[\]]/g, '');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(landing(code, `${secure ? 'wss' : 'ws'}://${host}`));
  });
  http.listen(opts.port);
  const wss = new WebSocketServer({ server: http, maxPayload: 16 * 1024 });
  // Hosting proxies drop connections that stay quiet for about a minute (a lobby waiting for a friend does).
  // Browsers and phones answer a ping on their own, which keeps the line open and exposes dead ones.
  const alive = new WeakMap<object, boolean>();
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, 25_000);
  wss.on('connection', (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    const session: Session = { ws };
    sessions.add(session);
    ws.on('message', (data) => {
      try {
        const message = JSON.parse(String(data));
        if (message && typeof message.t === 'string') handle(session, message);
      } catch (err) {
        console.error('bad message', err);
        send(session, { t: 'error', code: 'bad_message' });
      }
    });
    ws.on('error', () => ws.close());
    ws.on('close', () => {
      sessions.delete(session);
      dropFromQueue(session);
      leaveRoom(session);
      release(session, false);
    });
  });

  return {
    wss,
    ready: new Promise<number>((resolve) => http.on('listening', () => resolve((http.address() as { port: number }).port))),
    close() {
      clearInterval(loop);
      clearInterval(saver);
      clearInterval(heartbeat);
      for (const l of lines.values()) clearTimeout(l.timer);
      store.flush();
      for (const s of sessions) s.ws.terminate();
      wss.close();
      http.close();
    },
  };
}
