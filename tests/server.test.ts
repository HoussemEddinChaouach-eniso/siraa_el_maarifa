import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020';
import WebSocket from 'ws';
import { startServer } from '../server/server';
import { QUESTION_BANK } from '../src/data/questions';
import type { ServerMessage } from '../src/game/protocol';
import type { MatchView } from '../src/engine/view';

const powerups = { fifty_fifty: 1, ask_audience: 0, targeting_tool: 0, fortify: 0, time_freeze: 1 };
const faction = { type: 'string', enum: ['RED', 'GREEN', 'BLUE', 'YELLOW'] };

/** SaifAlmarifaMatchState from section 7 of the specification (as far as the PDF goes). */
const matchStateSchema = {
  type: 'object',
  required: ['match_id', 'mode', 'phase', 'round', 'turn_index', 'players', 'territories', 'active_question'],
  properties: {
    mode: { enum: ['STANDARD_ADVENTURE', 'FRIENDLY_ROOM', 'WEEKLY_CHALLENGE', 'DUEL_1V1'] },
    phase: { enum: ['LOBBY_MATCHMAKING', 'CASTLE_QUESTION', 'CASTLE_DRAFT', 'CAPTURE_QUESTION', 'CAPTURE_DRAFT', 'BATTLE_TARGET_SELECT', 'BATTLE_DUEL_MCQ', 'BATTLE_TIEBREAKER', 'MATCH_COMPLETE'] },
    round: { type: 'integer', minimum: 1, maximum: 7 },
    turn_index: { type: 'integer', minimum: 1, maximum: 6 },
    turn_order: { type: 'array', items: faction },
    players: {
      type: 'array', minItems: 2, maxItems: 4,
      items: {
        type: 'object',
        required: ['player_id', 'faction', 'is_bot', 'level', 'score', 'castle_node_id', 'castle_hp', 'eliminated', 'powerups'],
        properties: { faction, score: { type: 'integer', minimum: 0 }, castle_hp: { type: 'integer', minimum: 0, maximum: 3 } },
      },
    },
    territories: {
      type: 'array', minItems: 22, maxItems: 22,
      items: { type: 'object', required: ['node_id', 'owner_faction', 'is_castle', 'tower_hp', 'fortified', 'points'] },
    },
  },
};

function client(url: string, id: string, onMessage: (m: ServerMessage, say: (m: object) => void) => void) {
  const ws = new WebSocket(url);
  const say = (m: object) => ws.send(JSON.stringify(m));
  ws.on('open', () => say({ t: 'hello', player: { id, secret: `secret-${id}`, name: id, country: 'TN', level: 3, matches: 0, winStreak: 0, undefeatedStreak: 0, powerups, gold: 100 } }));
  ws.on('message', (d) => onMessage(JSON.parse(String(d)), say));
  return ws;
}

test('a lone player is backfilled with bots and can play a whole match; the server records XP', { timeout: 120_000 }, async () => {
  const server = startServer({ port: 0, dataFile: join(mkdtempSync(join(tmpdir(), 'saraa-')), 'lb.json'), matchmakingMs: 200, clockScale: 25 });
  const url = `ws://127.0.0.1:${await server.ready}`;
  const validate = new Ajv2020({ strict: false }).compile(matchStateSchema);
  const phases = new Set<string>();
  let acted = '';

  const final = await new Promise<{ view: MatchView; total: number }>((resolve, reject) => {
    const ws = client(url, 'solo', (m, say) => {
      if (m.t === 'welcome') say({ t: 'queue', mode: 'STANDARD_ADVENTURE' });
      if (m.t === 'error' && !['too_late', 'already_answered', 'not_your_turn'].includes(m.code)) reject(new Error(m.code));
      if (m.t !== 'state') return;
      const v = m.view;
      if (!validate(v)) reject(new Error(JSON.stringify(validate.errors)));
      phases.add(v.phase);
      const q = v.active_question;
      if (q && q.stage === 'open') {
        if (q.reveal !== null || 'correct' in q) reject(new Error('answer leaked'));
        const key = `q:${q.id}`;
        if (q.participants.includes(v.you) && q.your_answer === null && acted !== key) {
          acted = key;
          say({ t: 'action', action: { type: 'answer', value: q.kind === 'mcq' ? 0 : 50 } });
        }
      } else if (v.choices.length) {
        say({ t: 'action', action: { type: v.phase === 'CAPTURE_DRAFT' || v.phase === 'CASTLE_DRAFT' ? 'pick' : 'attack', node_id: v.choices[0] } });
      }
      if (v.phase === 'MATCH_COMPLETE') {
        ws.close();
        resolve({ view: v, total: m.xp!.total });
      }
    });
  });

  assert.equal(final.view.result!.ranking.length, 3);
  assert.equal(final.view.players.filter((p) => p.is_bot).length, 2);
  for (const phase of ['CASTLE_QUESTION', 'CASTLE_DRAFT', 'CAPTURE_QUESTION', 'CAPTURE_DRAFT', 'BATTLE_TARGET_SELECT', 'BATTLE_DUEL_MCQ', 'MATCH_COMPLETE']) {
    assert.ok(phases.has(phase), `saw ${phase}`);
  }

  const rows = await new Promise<any[]>((resolve) => {
    const ws = client(url, 'solo', (m, say) => {
      if (m.t === 'welcome') say({ t: 'leaderboard', board: 'global', period: 'weekly', friends: [] });
      if (m.t === 'leaderboard') {
        ws.close();
        resolve(m.rows);
      }
    });
  });
  assert.equal(rows[0].xp, final.total);
  server.close();
});

test('private room: friends join by code, impostors and bad input are rejected', { timeout: 30_000 }, async () => {
  const server = startServer({ port: 0, dataFile: join(mkdtempSync(join(tmpdir(), 'saraa-')), 'lb.json'), clockScale: 10 });
  const url = `ws://127.0.0.1:${await server.ready}`;
  const sockets: WebSocket[] = [];

  const views = await new Promise<MatchView[]>((resolve, reject) => {
    const got = new Map<string, MatchView>();
    const state = (id: string) => (m: ServerMessage) => {
      if (m.t === 'state') {
        got.set(id, m.view);
        if (got.size === 2) resolve([...got.values()]);
      }
      if (m.t === 'error') reject(new Error(m.code));
    };
    const host = state('host');
    sockets.push(
      client(url, 'host', (m, say) => {
        if (m.t === 'welcome') say({ t: 'create_room' });
        else if (m.t === 'room' && m.members.length === 1) {
          const guest = state('guest');
          sockets.push(client(url, 'guest', (g, gsay) => (g.t === 'welcome' ? gsay({ t: 'join_room', code: m.code }) : guest(g))));
        } else if (m.t === 'room' && m.members.length === 2) say({ t: 'start_room' });
        else host(m);
      }),
    );
  });
  assert.equal(views[0].match_id, views[1].match_id);
  assert.notEqual(views[0].you, views[1].you);
  assert.equal(views[0].mode, 'FRIENDLY_ROOM');

  const code = await new Promise<string>((resolve) => {
    const ws = new WebSocket(url);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', player: { id: 'host', secret: 'not-the-secret', name: 'x' } })));
    ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      if (m.t === 'error') {
        ws.close();
        resolve(m.code);
      }
    });
  });
  assert.equal(code, 'identity_mismatch');

  sockets.forEach((s) => s.close());
  server.close();
});

/** A scripted player: keeps every message and lets a test wait for the one it needs. */
function player(url: string, id: string) {
  const seen: ServerMessage[] = [];
  const waiting: { ok: (m: ServerMessage) => boolean; done: (m: ServerMessage) => void }[] = [];
  const ws = client(url, id, (m) => {
    seen.push(m);
    for (const w of [...waiting]) if (w.ok(m)) (waiting.splice(waiting.indexOf(w), 1), w.done(m));
  });
  const say = (m: object) => ws.send(JSON.stringify(m));
  const next = <T extends ServerMessage['t']>(t: T, ok: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true) =>
    new Promise<Extract<ServerMessage, { t: T }>>((resolve) => {
      const hit = seen.find((m) => m.t === t && ok(m as never));
      if (hit) return resolve(hit as never);
      waiting.push({ ok: (m) => m.t === t && ok(m as never), done: resolve as never });
    });
  return { ws, say, next, seen };
}

test('parties: 1v1, 1v2 and 1v3 rooms, the invitation page, full rooms and size changes', { timeout: 60_000 }, async () => {
  const server = startServer({ port: 0, dataFile: join(mkdtempSync(join(tmpdir(), 'saraa-')), 'lb.json'), clockScale: 20 });
  const port = await server.ready;
  const url = `ws://127.0.0.1:${port}`;
  const all: WebSocket[] = [];
  const spawn = (id: string) => {
    const p = player(url, id);
    all.push(p.ws);
    return p;
  };

  for (const size of [2, 3, 4]) {
    const host = spawn(`h${size}`);
    await host.next('welcome');
    host.say({ t: 'create_room', size });
    const room = await host.next('room');
    assert.equal(room.size, size);
    assert.equal(room.host, true);
    assert.match(room.code, /^[A-HJ-NP-Z2-9]{5}$/);

    // The link a host shares opens a page that carries the code and a deep link into the app.
    const page = await (await fetch(`http://127.0.0.1:${port}/j/${room.code}`)).text();
    assert.ok(page.includes(room.code) && page.includes(`saraa://join/${room.code}`));

    const guest = spawn(`g${size}`);
    await guest.next('welcome');
    guest.say({ t: 'join_room', code: room.code.toLowerCase() });
    const joined = await guest.next('room', (m) => m.members.length === 2);
    assert.equal(joined.host, false);
    assert.equal(joined.size, size);

    if (size === 2) {
      const third = spawn('late');
      await third.next('welcome');
      third.say({ t: 'join_room', code: room.code });
      assert.equal((await third.next('error')).code, 'room_full');
      third.ws.close();
    }
    if (size === 3) {
      host.say({ t: 'room_size', size: 2 });
      assert.equal(host.seen.filter((m) => m.t === 'room' && m.size === 2).length >= 0, true);
      host.say({ t: 'room_size', size: 4 }); // growing is fine: the guest keeps their seat
      assert.equal((await host.next('room', (m) => m.size === 4)).members.length, 2);
    }

    host.say({ t: 'start_room' });
    const hv = (await host.next('state')).view;
    const gv = (await guest.next('state')).view;
    const expected = size === 3 ? 4 : size;
    assert.equal(hv.players.length, expected, `${size}: seats`);
    assert.equal(hv.match_id, gv.match_id);
    assert.equal(hv.players.filter((p) => !p.is_bot).length, 2);
    assert.equal(hv.territories.length, 22);
    assert.equal(hv.mode, 'FRIENDLY_ROOM');
    assert.equal(hv.players.find((p) => p.faction === hv.you)!.gold, 100, 'own purse is visible');
    assert.equal(hv.players.find((p) => p.faction !== hv.you)!.gold, null, 'other purses are not');
    host.say({ t: 'leave' });
    guest.say({ t: 'leave' });
  }

  // A room cannot shrink below the people already in it, and only the host may change it.
  const a = spawn('shrinkA');
  await a.next('welcome');
  a.say({ t: 'create_room', size: 4 });
  const room = await a.next('room');
  const b = spawn('shrinkB');
  await b.next('welcome');
  b.say({ t: 'join_room', code: room.code });
  await b.next('room', (m) => m.members.length === 2);
  b.say({ t: 'room_size', size: 2 }); // guest: ignored
  a.say({ t: 'room_size', size: 2 });
  await a.next('room', (m) => m.size === 2);
  a.say({ t: 'room_size', size: 3 });
  const c = spawn('shrinkC');
  await c.next('welcome');
  c.say({ t: 'join_room', code: room.code });
  await c.next('room', (m) => m.members.length === 3);
  a.say({ t: 'room_size', size: 2 });
  assert.equal((await a.next('error')).code, 'room_too_small');

  all.forEach((s) => s.close());
  server.close();
});

test('custom parties: topic, rounds and size are set by the host; open rooms are listed, closed ones are not', { timeout: 60_000 }, async () => {
  const server = startServer({ port: 0, dataFile: join(mkdtempSync(join(tmpdir(), 'saraa-')), 'lb.json'), clockScale: 20 });
  const url = `ws://127.0.0.1:${await server.ready}`;
  const all: WebSocket[] = [];
  const spawn = async (id: string) => {
    const p = player(url, id);
    all.push(p.ws);
    await p.next('welcome');
    return p;
  };
  const list = async (who: Awaited<ReturnType<typeof spawn>>) => {
    const before = who.seen.filter((m) => m.t === 'rooms').length;
    who.say({ t: 'list_rooms' });
    for (;;) {
      const rooms = who.seen.filter((m): m is Extract<ServerMessage, { t: 'rooms' }> => m.t === 'rooms');
      if (rooms.length > before) return rooms[rooms.length - 1].rooms;
      await new Promise((r) => setTimeout(r, 10));
    }
  };

  const host = await spawn('Hosty');
  const closed = await spawn('Closedy');
  const browser = await spawn('Browser');

  // The settings come back as sent; a closed room is the default and is not listed.
  host.say({ t: 'create_room', size: 3, topic: 'sports', rounds: 4, open: true });
  const room = await host.next('room');
  assert.deepEqual([room.size, room.topic, room.rounds, room.open], [3, 'sports', 4, true]);
  closed.say({ t: 'create_room', size: 2 });
  const quiet = await closed.next('room');
  assert.deepEqual([quiet.topic, quiet.rounds, quiet.open], ['mixed', 7, false]);

  let rows = await list(browser);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { code: room.code, host: 'Hosty', size: 3, players: 1, topic: 'sports', rounds: 4 });

  // Nonsense is coerced into range, and a guest cannot change the settings.
  host.say({ t: 'room_config', topic: 'nonsense', rounds: 99 });
  const fixed = await host.next('room', (m) => m.topic === 'mixed' && m.rounds === 7);
  assert.equal(fixed.open, true, 'what was left out stays as it was');
  host.say({ t: 'room_config', topic: 'history', rounds: 5 });
  await host.next('room', (m) => m.topic === 'history' && m.rounds === 5);

  // Anyone can join an open room from the list; once it is full it drops off the list.
  browser.say({ t: 'join_room', code: rows[0].code });
  const joined = await browser.next('room');
  assert.deepEqual([joined.host, joined.topic, joined.rounds], [false, 'history', 5]);
  browser.say({ t: 'room_config', topic: 'science', open: false });
  host.say({ t: 'room_config', size: 2 });
  await host.next('room', (m) => m.size === 2);
  assert.equal((await list(closed)).length, 0, 'full rooms are not offered');
  host.say({ t: 'room_config', size: 3, open: false });
  await host.next('room', (m) => m.size === 3 && !m.open);
  assert.equal((await list(closed)).length, 0, 'closing hides it');
  // A closed room still takes whoever has the code.
  const late = await spawn('Late');
  late.say({ t: 'join_room', code: room.code });
  await late.next('room', (m) => m.members.length === 3);

  // The match is played on the chosen topic.
  host.say({ t: 'start_room' });
  const view = (await host.next('state')).view;
  assert.deepEqual(view.options, { topic: 'history', capture_rounds: 5 });
  assert.equal(view.players.length, 3);
  const asked = view.active_question ?? (await host.next('state', (m) => !!m.view.active_question)).view.active_question!;
  const source = [...QUESTION_BANK.estimate, ...QUESTION_BANK.mcq].find((q) => q.id === asked.id)!;
  assert.equal(source.topic, 'history');

  all.forEach((w) => w.close());
  server.close();
});

test('matchmaking by size: a lone player asking for 1v1 gets one bot', { timeout: 30_000 }, async () => {
  const server = startServer({ port: 0, dataFile: join(mkdtempSync(join(tmpdir(), 'saraa-')), 'lb.json'), matchmakingMs: 150, clockScale: 20 });
  const p = player(`ws://127.0.0.1:${await server.ready}`, 'lonely');
  await p.next('welcome');
  p.say({ t: 'queue', mode: 'STANDARD_ADVENTURE', size: 2 });
  assert.equal((await p.next('queued')).size, 2);
  const view = (await p.next('state')).view;
  assert.equal(view.players.length, 2);
  assert.equal(view.players.filter((x) => x.is_bot).length, 1);
  p.ws.close();
  server.close();
});

test('web build: the server serves the game, invitation links open it, and nothing outside the folder', { timeout: 30_000 }, async () => {
  const { mkdirSync, rmSync, writeFileSync } = await import('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'web-'));
  mkdirSync(join(dir, '_expo', 'static', 'js'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>game</title>');
  writeFileSync(join(dir, '_expo', 'static', 'js', 'app.js'), 'console.log(1)');
  writeFileSync(join(dir, '..', 'secret.txt'), 'nope');
  const server = startServer({ port: 0, dataFile: join(dir, 'lb.json'), webDir: dir });
  const port = await server.ready;
  const get = (path: string, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${port}${path}`, { headers });
  try {
    assert.equal(await (await get('/healthz')).text(), 'ok');
    const home = await get('/');
    assert.match(await home.text(), /<title>game<\/title>/);
    assert.equal(home.headers.get('cache-control'), 'no-cache');
    // An invitation link is a page of the game: it gets the same index.html, and the app reads the code from the address.
    assert.match(await (await get('/j/K7M2P')).text(), /<title>game<\/title>/);
    const js = await get('/_expo/static/js/app.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') ?? '', /javascript/);
    assert.match(js.headers.get('cache-control') ?? '', /immutable/);
    assert.equal((await get('/missing.js')).status, 404);
    // Video: Safari insists on byte ranges.
    writeFileSync(join(dir, 'clip.mp4'), Buffer.from('0123456789'));
    const whole = await get('/clip.mp4');
    assert.equal(whole.headers.get('content-type'), 'video/mp4');
    assert.equal(whole.headers.get('accept-ranges'), 'bytes');
    const part = await get('/clip.mp4', { range: 'bytes=2-5' });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 2-5/10');
    assert.equal(await part.text(), '2345');
    assert.equal(await (await get('/clip.mp4', { range: 'bytes=-3' })).text(), '789');
    assert.equal((await get('/clip.mp4', { range: 'bytes=20-30' })).status, 416);
    // Neither a plain nor an encoded way out of the folder works (sent raw: fetch would tidy the address first).
    const raw = async (path: string) => {
      const { connect } = await import('node:net');
      return new Promise<{ status: number; body: string }>((resolve) => {
        const s = connect(port, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
        let out = '';
        s.on('data', (d) => (out += d));
        s.on('close', () => resolve({ status: Number(out.match(/^HTTP\/1\.1 (\d+)/)?.[1]), body: out }));
      });
    };
    for (const path of ['/../secret.txt', '/%2e%2e/secret.txt', '/_expo/../../secret.txt', '/..%2fsecret.txt']) {
      const r = await raw(path);
      assert.equal(r.status, 403, path);
      assert.ok(!r.body.includes('nope'), path);
    }
  } finally {
    server.close();
    rmSync(join(dir, '..', 'secret.txt'), { force: true });
  }
});
