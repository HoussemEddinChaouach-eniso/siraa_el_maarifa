import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUESTION_BANK } from '../src/data/questions';
import { MatchEngine } from '../src/engine/engine';
import { MAP_NODES, areAdjacent, distance } from '../src/engine/map';
import { makeBots } from '../src/engine/names';
import { applyMatch, computeXp, goldFor, newProfile, regen, roll, spend, weekStart, REGEN_MS } from '../src/engine/progression';
import { Rng } from '../src/engine/rng';
import { CASTLE_GAP, PICKS, PRICE, TIMING } from '../src/engine/rules';
import { MatchRunner } from '../src/engine/runner';
import { type Faction, type PlayerSetup } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { parseInvite, inviteLink } from '../src/game/invite';
import { TOPIC_LIST, sanitizeOptions, type Topic } from '../src/engine/topics';

const full = () => ({ fifty_fifty: 3, ask_audience: 3, targeting_tool: 3, fortify: 3, time_freeze: 3 });
const humans = (n = 3): PlayerSetup[] =>
  ['a', 'b', 'c', 'd'].slice(0, n).map((id) => ({ player_id: id, display_name: id, is_bot: false, level: 10, powerups: full(), gold: 500 }));
const make = (seed = 1, players = humans()) =>
  new MatchEngine({ match_id: 'm', mode: 'STANDARD_ADVENTURE', players, bank: QUESTION_BANK, seed }, 0);

/** Steps a match by hand with a virtual clock. */
class Driver {
  now = 0;
  constructor(readonly e: MatchEngine) {}
  get seats(): Faction[] {
    return this.e.state.players.map((p) => p.faction);
  }
  wait(ms: number) {
    this.now += ms;
    this.e.tick(this.now);
  }
  start() {
    this.wait(TIMING.intro);
  }
  answer(f: Faction, value: number, after = 100) {
    this.now += after;
    assert.equal(this.e.apply({ type: 'answer', faction: f, value }, this.now), null);
  }
  endReveal() {
    this.wait(TIMING.reveal);
  }
  /** Skip the opening: let the castle question run out, then everyone builds on the first legal land in ranking order. */
  placeCastles() {
    this.start();
    while (this.e.state.phase === 'CASTLE_QUESTION') this.wait(1_000);
    while (this.e.state.phase === 'CASTLE_DRAFT') {
      const f = this.e.state.draft_queue[0];
      assert.equal(this.e.apply({ type: 'pick', faction: f, node_id: this.e.castleChoices()[0] }, this.now), null);
    }
  }
  /** Play the capture phase with random picks until the first battle turn. */
  skipCapture() {
    this.start();
    while (this.e.state.phase !== 'BATTLE_TARGET_SELECT') this.wait(1_000);
  }
  correct() {
    return this.e.state.active_question!.correct;
  }
  wrong() {
    return (this.correct() + 1) % 4;
  }
  /** Rig the board: the active attacker borders the defender's chosen node. */
  setup(defenderNodeIsCastle: boolean) {
    const e = this.e;
    const attacker = e.activeFaction()!;
    const others = this.seats.filter((f) => f !== attacker);
    // Someone who holds ordinary land, when a plain duel is wanted (a poor ranker may own only a castle).
    const defender = (defenderNodeIsCastle ? undefined : others.find((f) => e.owned(f).some((t) => !t.is_castle))) ?? others[0];
    const home = e.player(defender).castle_node_id;
    if (!defenderNodeIsCastle && !e.owned(defender).some((t) => !t.is_castle)) {
      const spare = e.state.territories.find((t) => !t.is_castle && t.owner_faction === attacker)!;
      spare.owner_faction = defender;
    }
    const target = defenderNodeIsCastle ? home : e.owned(defender).find((t) => !t.is_castle)!.node_id;
    const neighbor = MAP_NODES[target - 1].neighbors.find((n) => !e.territory(n).is_castle)!;
    e.territory(neighbor).owner_faction = attacker;
    return { attacker, defender, target };
  }
}

test('map: 22 territories, symmetric links, at least 2 neighbours each, one connected world', () => {
  assert.equal(MAP_NODES.length, 22);
  for (const n of MAP_NODES) {
    assert.ok(n.neighbors.length >= 2, `node ${n.id}`);
    for (const m of n.neighbors) assert.ok(MAP_NODES[m - 1].neighbors.includes(n.id), `${n.id}<->${m}`);
    assert.ok(distance(1, n.id) < Infinity, `node ${n.id} is cut off`);
  }
});

test('start: the world is neutral, castles come from the opening question (2, 3 and 4 players)', () => {
  for (const n of [2, 3, 4]) {
    for (let seed = 1; seed <= 150; seed++) {
      const e = make(seed, humans(n));
      assert.equal(e.state.phase, 'LOBBY_MATCHMAKING');
      assert.equal(e.state.territories.filter((t) => t.owner_faction || t.is_castle).length, 0);
      assert.equal(e.unclaimed().length, 22);
      assert.equal(e.state.players.length, n);
      assert.ok(e.state.players.every((p) => p.castle_node_id === 0 && p.score === 0 && p.castle_hp === 3));
      assert.equal(new Set(e.state.players.map((p) => p.faction)).size, n);
    }
  }
  assert.throws(() => make(1, humans(1)));
  assert.throws(() => make(1, [...humans(4), humans(1)[0]]));
});

test('castles: the opening question ranks the players, who then build one by one in that order', () => {
  const d = new Driver(make(5));
  d.start();
  assert.equal(d.e.state.phase, 'CASTLE_QUESTION');
  assert.equal(d.e.state.active_question!.kind, 'estimate');
  assert.deepEqual(d.e.state.active_question!.participants, d.seats);
  const [a, b, c] = d.seats;
  const x = d.correct();
  d.answer(c, x + 1, 100);
  d.answer(a, x + 4, 100);
  d.answer(b, x - 400, 100);
  assert.deepEqual(d.e.state.active_question!.ranking, [c, a, b]);
  d.endReveal();
  assert.equal(d.e.state.phase, 'CASTLE_DRAFT');
  assert.deepEqual(d.e.state.draft_queue, [c, a, b], 'one castle each, closest first');
  assert.equal(d.e.activeFaction(), c);
  assert.equal(buildView(d.e, c, d.now).choices.length, 22, 'the first builder may choose anywhere');
  assert.deepEqual(buildView(d.e, a, d.now).choices, [], 'the others wait');

  assert.equal(d.e.apply({ type: 'pick', faction: a, node_id: 1 }, d.now), 'not_your_turn');
  assert.equal(d.e.apply({ type: 'pick', faction: c, node_id: 17 }, d.now), null);
  assert.equal(d.e.territory(17).is_castle, true);
  assert.equal(d.e.territory(17).owner_faction, c);
  assert.equal(d.e.territory(17).points, 1000);
  assert.equal(d.e.territory(17).tower_hp, 3);
  assert.equal(d.e.player(c).castle_node_id, 17);
  assert.equal(d.e.player(c).score, 1000);

  // Not on a castle, and not next to one.
  for (const bad of [17, ...MAP_NODES[16].neighbors]) {
    assert.equal(d.e.apply({ type: 'pick', faction: a, node_id: bad }, d.now), 'invalid_node', `node ${bad}`);
  }
  assert.equal(d.e.apply({ type: 'pick', faction: a, node_id: 1 }, d.now), null);
  assert.equal(d.e.apply({ type: 'pick', faction: c, node_id: 5 }, d.now), 'not_your_turn');
  assert.equal(d.e.apply({ type: 'pick', faction: b, node_id: 22 }, d.now), null);
  assert.equal(d.e.state.phase, 'CAPTURE_QUESTION', 'the capture questions follow');
  assert.equal(d.e.state.round, 1);
  assert.equal(d.e.territory(1).owner_faction, a);
  assert.equal(d.e.territory(22).owner_faction, b);
  assert.deepEqual(d.e.state.events.filter((e) => e.kind === 'castle').map((e) => [e.actor, e.node_id]), [[c, 17], [a, 1], [b, 22]]);
});

test('castles: a builder who is too slow gets a legal spot, and nobody who stays silent blocks the match', () => {
  for (const n of [2, 3, 4]) {
    for (let seed = 1; seed <= 40; seed++) {
      const d = new Driver(make(seed, humans(n)));
      d.start();
      while (d.e.state.phase === 'CASTLE_QUESTION' || d.e.state.phase === 'CASTLE_DRAFT') d.wait(1_000);
      const castles = d.e.state.territories.filter((t) => t.is_castle).map((t) => t.node_id);
      assert.equal(castles.length, n);
      for (const x of castles) for (const y of castles) assert.ok(x === y || distance(x, y) >= 2, `seed ${seed}: castles ${x} and ${y}`);
      assert.ok(d.e.state.players.every((p) => p.castle_node_id > 0 && d.e.territory(p.castle_node_id).owner_faction === p.faction));
      assert.equal(d.e.state.phase, 'CAPTURE_QUESTION');
    }
  }
});

test('castles: whatever the earlier players choose, a legal site is left for everyone (4 players, every sequence)', () => {
  const legal = (placed: number[]) => MAP_NODES.map((m) => m.id).filter((id) => placed.every((c) => distance(c, id) >= CASTLE_GAP));
  let sequences = 0;
  const walk = (placed: number[]) => {
    if (placed.length === 4) return void sequences++;
    const options = legal(placed);
    assert.ok(options.length > 0, `no site left after ${placed.join(',')}`);
    for (const id of options) walk([...placed, id]);
  };
  walk([]);
  assert.ok(sequences > 1000);
});

test('capture: closest wins, speed breaks ties, picks follow the ranking', () => {
  const d = new Driver(make(5));
  d.placeCastles();
  assert.equal(d.e.state.phase, 'CAPTURE_QUESTION');
  const [a, b, c] = d.seats;
  const x = d.correct();
  d.answer(b, x + 5, 100);
  d.answer(c, x - 5, 100); // same error as b but slower
  d.answer(a, x + 50, 100);
  assert.deepEqual(d.e.state.active_question!.ranking, [b, c, a]);
  d.endReveal();
  assert.deepEqual(d.e.state.draft_queue, [b, b, c], 'winner 2, second 1, last none');
  assert.equal(d.e.apply({ type: 'pick', faction: a, node_id: d.e.unclaimed()[0] }, d.now), 'not_your_turn');
  assert.equal(d.e.apply({ type: 'pick', faction: b, node_id: d.e.player(a).castle_node_id }, d.now), 'invalid_node');
});

test('capture: a land may only be taken next to land you already hold, so empires spread out from the castle', () => {
  const d = new Driver(make(11));
  d.placeCastles();
  const [a, b, c] = d.seats;
  const x = d.correct();
  d.answer(b, x, 100);
  d.answer(c, x + 9, 100);
  d.answer(a, x + 99, 100);
  d.endReveal();
  assert.deepEqual(d.e.state.draft_queue, [b, b, c]);
  const home = d.e.player(b).castle_node_id;
  const border = (f: Faction) => d.e.unclaimed().filter((id) => d.e.owned(f).some((t) => areAdjacent(t.node_id, id))).sort((p, q) => p - q);
  const seen = (f: Faction) => [...buildView(d.e, f, d.now).choices].sort((p, q) => p - q);
  assert.deepEqual(seen(b), border(b), 'the view offers exactly the free lands next to yours');
  assert.deepEqual(seen(a), [], 'and nothing when it is not your turn');
  assert.ok(seen(b).length > 0 && seen(b).length < d.e.unclaimed().length);

  const far = d.e.unclaimed().find((id) => !border(b).includes(id))!;
  assert.equal(d.e.apply({ type: 'pick', faction: b, node_id: far }, d.now), 'invalid_node', 'no jumping');
  const first = border(b)[0];
  assert.equal(d.e.apply({ type: 'pick', faction: b, node_id: first }, d.now), null);
  assert.ok(areAdjacent(first, home) || d.e.owned(b).some((t) => t.node_id !== first && areAdjacent(t.node_id, first)));
  // The land just taken opens up its own neighbours.
  const next = d.e.unclaimed().filter((id) => areAdjacent(first, id) && !areAdjacent(home, id));
  if (next.length) assert.equal(d.e.apply({ type: 'pick', faction: b, node_id: next[0] }, d.now), null, 'the empire grows outwards');
});

test('capture: a player hemmed in on every side hands the pick down the ranking', () => {
  const d = new Driver(make(12));
  d.placeCastles();
  const [a, b, c] = d.seats;
  const x = d.correct();
  d.answer(b, x, 100);
  d.answer(c, x + 9, 100);
  d.answer(a, x + 99, 100);
  // Wall b in: every free land next to its castle now belongs to a.
  for (const id of d.e.unclaimed()) {
    if (areAdjacent(id, d.e.player(b).castle_node_id)) d.e.territory(id).owner_faction = a;
  }
  assert.equal(d.e.captureChoices(b).length, 0);
  d.endReveal();
  assert.equal(d.e.state.phase, 'CAPTURE_DRAFT');
  assert.equal(d.e.state.draft_queue.length, 3, 'all three lands are still handed out');
  assert.equal(d.e.state.draft_queue[0], c, "b's first pick went to the next in the ranking");
  assert.equal(d.e.activeFaction(), c);
  assert.deepEqual(buildView(d.e, c, d.now).choices, d.e.captureChoices(c));
  const claimsBefore = d.e.state.events.filter((e) => e.kind === 'claim').length;
  while (d.e.state.phase === 'CAPTURE_DRAFT' && d.e.state.round === 1) d.wait(1_000);
  const claims = d.e.state.events.filter((e) => e.kind === 'claim').slice(claimsBefore);
  assert.equal(claims.length, 3, 'the question still handed out 3 lands');
  assert.ok(claims.every((e) => e.actor !== b), 'none of them to the walled-in player');
});

test('capture: after the whole phase every empire is one connected piece and the map is full', () => {
  for (const n of [2, 3, 4]) {
    for (let seed = 1; seed <= 60; seed++) {
      const e = make(seed, humans(n));
      const r = new MatchRunner(e, seed);
      let now = 0;
      while (e.state.phase !== 'BATTLE_TARGET_SELECT') {
        now += 500;
        r.tick(now);
      }
      assert.equal(e.unclaimed().length, 0, `seed ${seed}`);
      for (const p of e.state.players) {
        const mine = e.owned(p.faction).map((t) => t.node_id);
        const reached = new Set([mine[0]]);
        const todo = [mine[0]];
        while (todo.length) {
          const at = todo.pop()!;
          for (const m of mine) if (!reached.has(m) && areAdjacent(at, m)) (reached.add(m), todo.push(m));
        }
        assert.equal(reached.size, mine.length, `${n} players, seed ${seed}: ${p.faction} has lands cut off from its castle`);
      }
    }
  }
});

test('capture: the picks table fills the world for every party size', () => {
  const table: Record<number, number[]> = PICKS;
  assert.deepEqual({ ...table }, { 2: [2, 1], 3: [2, 1, 0], 4: [2, 1, 0, 0] });
  for (const n of [2, 3, 4]) {
    assert.ok(table[n].length === n);
    const d = new Driver(make(9, humans(n)));
    d.skipCapture();
    assert.equal(d.e.unclaimed().length, 0, `${n} players`);
    assert.equal(d.e.state.round, 1);
    assert.equal(d.e.state.turn_index, 1);
    assert.ok(d.e.state.used_questions.length <= 8, 'the castle question plus at most 7 capture questions');
  }
});

test('battle order rotates and attacks are shared out evenly', () => {
  for (const n of [2, 3, 4]) {
    const d = new Driver(make(3, humans(n)));
    d.skipCapture();
    const turns: Faction[] = [];
    let last = -1;
    while (d.e.state.phase !== 'MATCH_COMPLETE') {
      const s = d.e.state;
      if (s.phase === 'BATTLE_TARGET_SELECT' && s.step !== last) {
        last = s.step;
        turns.push(d.e.activeFaction()!);
      }
      d.wait(1_000);
    }
    const seats = d.seats;
    if (d.e.state.elimination_order.length === 0) {
      assert.equal(turns.length, 12, `${n} players`);
      for (const f of seats) assert.equal(turns.filter((t) => t === f).length, 12 / n);
    }
    assert.deepEqual(turns.slice(0, n), seats.slice(0, n), 'round 1 follows the seat order');
  }
});

test('duel: capture raises value 200 -> 300 -> 400; a failed attack gives the defender +100', () => {
  const d = new Driver(make(11));
  d.skipCapture();
  const { attacker, defender, target } = d.setup(false);
  assert.equal(d.e.territory(target).points, 200);
  assert.equal(d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now), null);
  d.answer(attacker, d.correct());
  d.answer(defender, d.wrong());
  assert.equal(d.e.territory(target).owner_faction, attacker);
  assert.equal(d.e.territory(target).points, 300);
  d.endReveal();

  const next = d.setup(false);
  d.e.apply({ type: 'attack', faction: next.attacker, node_id: next.target }, d.now);
  const before = d.e.player(next.defender).defense_bonus;
  d.answer(next.attacker, d.wrong());
  d.answer(next.defender, d.wrong());
  assert.equal(d.e.player(next.defender).defense_bonus, before + 100);
});

test('duel: both correct goes to an estimation tiebreaker', () => {
  const d = new Driver(make(12));
  d.skipCapture();
  const { attacker, defender, target } = d.setup(false);
  d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now);
  d.answer(attacker, d.correct());
  d.answer(defender, d.correct());
  d.endReveal();
  assert.equal(d.e.state.phase, 'BATTLE_TIEBREAKER');
  d.answer(attacker, d.correct());
  d.answer(defender, d.correct() + 3);
  assert.equal(d.e.territory(target).owner_faction, attacker);
});

test('siege: three wins in a row eliminate the owner and transfer everything', () => {
  const d = new Driver(make(21));
  d.skipCapture();
  const { attacker, defender, target } = d.setup(true);
  const others = d.e.owned(defender).filter((t) => !t.is_castle).map((t) => t.node_id);
  assert.equal(d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now), null);
  for (let hit = 1; hit <= 3; hit++) {
    d.answer(attacker, d.correct());
    d.answer(defender, d.wrong());
    assert.equal(d.e.territory(target).tower_hp, 3 - hit);
    d.endReveal();
  }
  assert.ok(d.e.player(defender).eliminated);
  assert.equal(d.e.owned(defender).length, 0);
  assert.equal(d.e.territory(target).points, 1000);
  assert.equal(d.e.territory(target).is_castle, false);
  for (const id of others) assert.equal(d.e.territory(id).points, 300);
});

test('1 vs 1: the match ends the moment one castle falls', () => {
  const d = new Driver(make(22, humans(2)));
  d.skipCapture();
  const { attacker, defender, target } = d.setup(true);
  d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now);
  for (let hit = 1; hit <= 3; hit++) {
    d.answer(attacker, d.correct());
    d.answer(defender, d.wrong());
    d.endReveal();
  }
  assert.equal(d.e.state.phase, 'MATCH_COMPLETE');
  assert.deepEqual(d.e.state.ranking, [attacker, defender]);
});

test('4 players: a match goes on until only one castle is left', () => {
  const d = new Driver(make(23, humans(4)));
  d.skipCapture();
  const { attacker, defender, target } = d.setup(true);
  d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now);
  for (let hit = 1; hit <= 3; hit++) {
    d.answer(attacker, d.correct());
    d.answer(defender, d.wrong());
    d.endReveal();
  }
  assert.equal(d.e.state.elimination_order.length, 1);
  assert.notEqual(d.e.state.phase, 'MATCH_COMPLETE');
});

test('fortify absorbs one hit', () => {
  const d = new Driver(make(31));
  d.skipCapture();
  const { attacker, defender, target } = d.setup(true);
  d.e.territory(target).fortified = true;
  d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now);
  d.answer(attacker, d.correct());
  d.answer(defender, d.wrong());
  assert.equal(d.e.territory(target).tower_hp, 3);
  assert.equal(d.e.territory(target).fortified, false);
  d.endReveal();
  assert.equal(d.e.state.phase, 'BATTLE_DUEL_MCQ', 'the siege continues');
});

test('targeting reaches distant land but never a castle, and costs one charge', () => {
  const d = new Driver(make(41));
  d.skipCapture();
  const f = d.e.activeFaction()!;
  const far = d.e.targetingTargets(f);
  assert.ok(far.every((n) => !d.e.territory(n).is_castle));
  assert.equal(d.e.apply({ type: 'attack', faction: f, node_id: far[0] }, d.now), 'invalid_node');
  assert.equal(d.e.apply({ type: 'attack', faction: f, node_id: far[0], use_targeting: true }, d.now), null);
  assert.equal(d.e.player(f).powerups.targeting_tool, 2);
});

test('skills: one use per question, hidden answers are really wrong and cannot be picked', () => {
  const d = new Driver(make(51));
  d.skipCapture();
  const { attacker, target } = d.setup(false);
  d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now);
  assert.equal(d.e.apply({ type: 'powerup', faction: attacker, powerup: 'fifty_fifty' }, d.now), null);
  const q = d.e.state.active_question!;
  assert.equal(q.hidden[attacker]!.length, 2);
  assert.ok(!q.hidden[attacker]!.includes(q.correct));
  assert.equal(d.e.player(attacker).powerups.fifty_fifty, 2);
  assert.equal(d.e.apply({ type: 'powerup', faction: attacker, powerup: 'fifty_fifty' }, d.now), 'not_applicable');
  assert.equal(d.e.apply({ type: 'answer', faction: attacker, value: q.hidden[attacker]![0] }, d.now), 'bad_value');
});

test('gold: a skill out of stock is bought on the spot, only if it can be used and only if you can afford it', () => {
  const players = humans();
  players.forEach((p) => (p.powerups = { fifty_fifty: 0, ask_audience: 0, targeting_tool: 0, fortify: 0, time_freeze: 0 }));
  players[0].gold = PRICE.fifty_fifty + PRICE.ask_audience - 1;
  const d = new Driver(make(52, players));
  d.skipCapture();
  const { attacker, target } = d.setup(false);
  const purse = () => d.e.player(attacker).gold;
  const start = purse();
  d.e.apply({ type: 'attack', faction: attacker, node_id: target }, d.now);
  assert.equal(d.e.apply({ type: 'powerup', faction: attacker, powerup: 'fifty_fifty' }, d.now), 'powerup_unavailable', 'no stock and no buy flag');
  assert.equal(d.e.apply({ type: 'powerup', faction: attacker, powerup: 'fifty_fifty', buy: true }, d.now), null);
  assert.equal(purse(), start - PRICE.fifty_fifty);
  assert.equal(d.e.player(attacker).powerups.fifty_fifty, 0, 'bought and used at once');
  assert.equal(d.e.apply({ type: 'powerup', faction: attacker, powerup: 'fifty_fifty', buy: true }, d.now), 'not_applicable');
  assert.equal(purse(), start - PRICE.fifty_fifty, 'a refused use costs nothing');
  assert.equal(d.e.apply({ type: 'powerup', faction: attacker, powerup: 'ask_audience', buy: true }, d.now), 'powerup_unavailable', 'too poor');
  assert.equal(purse(), start - PRICE.fifty_fifty);
});

test('gold: fortify and targeting can be bought during the target phase', () => {
  const players = humans();
  players.forEach((p) => (p.powerups = { fifty_fifty: 0, ask_audience: 0, targeting_tool: 0, fortify: 0, time_freeze: 0 }));
  const d = new Driver(make(53, players));
  d.skipCapture();
  const f = d.e.activeFaction()!;
  const mine = d.e.owned(f)[0].node_id;
  assert.equal(d.e.apply({ type: 'fortify', faction: f, node_id: mine }, d.now), 'powerup_unavailable');
  assert.equal(d.e.apply({ type: 'fortify', faction: f, node_id: mine, buy: true }, d.now), null);
  assert.equal(d.e.player(f).gold, 500 - PRICE.fortify);
  assert.ok(d.e.territory(mine).fortified);
  const view = buildView(d.e, f, d.now);
  assert.equal(view.players.find((p) => p.faction === f)!.gold, 500 - PRICE.fortify);
  assert.equal(view.players.find((p) => p.faction !== f)!.gold, null, 'other purses stay private');
});

test('views never leak the answer, the options of others or their inventory before the reveal', () => {
  const d = new Driver(make(61));
  d.start();
  const [a, b] = d.seats;
  d.answer(a, d.correct());
  const view = buildView(d.e, b, d.now);
  assert.equal(view.active_question!.reveal, null);
  assert.ok(!('correct' in view.active_question!));
  assert.equal(view.active_question!.your_answer, null);
  assert.deepEqual(view.players.find((p) => p.faction === a)!.powerups, {});
});

test('late answers are rejected', () => {
  const d = new Driver(make(71));
  d.start();
  const late = d.now + TIMING.question + TIMING.grace + 1;
  assert.equal(d.e.apply({ type: 'answer', faction: d.seats[0], value: 1 }, late), 'too_late');
});

test('600 bot-only matches of every size finish with consistent state', () => {
  let eliminations = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const n = 2 + (seed % 3);
    const rng = new Rng(seed);
    const tier = (['easy', 'medium', 'hard'] as const)[seed % 3];
    const e = make(seed, makeBots(n, tier, 5, rng));
    const runner = new MatchRunner(e, seed);
    let now = 0;
    while (e.state.phase !== 'MATCH_COMPLETE') {
      now += 250;
      runner.tick(now);
      assert.ok(now < 20 * 60_000, `seed ${seed} stuck in ${e.state.phase}`);
    }
    assert.equal(e.unclaimed().length, 0);
    assert.equal(new Set(e.state.ranking).size, n);
    eliminations += e.state.elimination_order.length;
    for (const p of e.state.players) {
      const land = e.owned(p.faction).reduce((a, t) => a + t.points, 0);
      assert.equal(p.score, land + p.defense_bonus);
      if (p.eliminated) assert.equal(e.owned(p.faction).length, 0);
      else assert.equal(e.territory(p.castle_node_id).tower_hp, p.castle_hp);
    }
  }
  assert.ok(eliminations > 0, 'castles do fall in normal play');
  console.log(`      castles fallen across 600 matches: ${eliminations}`);
});

test('topics: every topic has enough questions to play a whole match without repeats', () => {
  const topics = TOPIC_LIST.map((t) => t.id).filter((t): t is Topic => t !== 'mixed');
  assert.equal(topics.length, 5);
  for (const t of topics) {
    const mcq = QUESTION_BANK.mcq.filter((q) => q.topic === t).length;
    const est = QUESTION_BANK.estimate.filter((q) => q.topic === t).length;
    // A match asks about 12.5 multiple-choice and 14 estimation questions on average (up to 16 and 21), tiebreakers included.
    assert.ok(mcq >= 60, `${t}: ${mcq} multiple-choice questions`);
    assert.ok(est >= 30, `${t}: ${est} estimation questions`);
  }
  assert.equal(QUESTION_BANK.mcq.length + QUESTION_BANK.estimate.length, new Set([...QUESTION_BANK.mcq, ...QUESTION_BANK.estimate].map((q) => q.id)).size);
  // The right answer is always the first option, and no option appears twice.
  for (const q of QUESTION_BANK.mcq) assert.equal(new Set(q.options).size, 4, q.text);
});

test('question bank: well-formed rows, no question written twice', () => {
  const squash = (t: string) => t.replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim();
  const seen = new Set<string>();
  for (const q of [...QUESTION_BANK.mcq, ...QUESTION_BANK.estimate]) {
    assert.ok(q.text.trim().endsWith('؟'), `question must end with a question mark: ${q.text}`);
    const key = squash(q.text);
    assert.ok(!seen.has(key), `written twice: ${q.text}`);
    seen.add(key);
  }
  for (const q of QUESTION_BANK.mcq) {
    assert.ok([1, 2, 3].includes(q.difficulty ?? 2), `difficulty: ${q.text}`);
    for (const o of q.options) assert.ok(o.trim().length > 0, `empty option: ${q.text}`);
    assert.ok(!q.text.includes(q.options[0]) || q.options[0].length < 4, `the answer is spelled out in the question: ${q.text}`);
  }
  for (const q of QUESTION_BANK.estimate) {
    assert.ok(Number.isFinite(q.answer) && q.scale > 0, `estimate numbers: ${q.text}`);
  }
});

test('topics: a themed match asks only about its topic, from the first question to the last tiebreaker', () => {
  for (const topic of ['geography', 'history', 'science', 'culture', 'sports'] as const) {
    for (let seed = 1; seed <= 12; seed++) {
      const n = 2 + (seed % 3);
      const e = new MatchEngine({ match_id: 'm', mode: 'FRIENDLY_ROOM', players: makeBots(n, 'medium', 5, new Rng(seed)), bank: QUESTION_BANK, seed, options: { topic } }, 0);
      const runner = new MatchRunner(e, seed);
      let now = 0;
      while (e.state.phase !== 'MATCH_COMPLETE') {
        now += 250;
        runner.tick(now);
        assert.ok(now < 20 * 60_000, `${topic} seed ${seed} stuck in ${e.state.phase}`);
      }
      assert.ok(e.state.used_questions.length >= 10);
      for (const id of e.state.used_questions) {
        const q = [...QUESTION_BANK.mcq, ...QUESTION_BANK.estimate].find((x) => x.id === id)!;
        assert.equal(q.topic, topic, `${topic} seed ${seed}: ${q.text}`);
      }
      assert.equal(new Set(e.state.used_questions).size, e.state.used_questions.length, 'no question twice');
    }
  }
});

test('rounds: the host sets how many capture questions are asked, and out-of-range values are coerced', () => {
  assert.deepEqual(sanitizeOptions(undefined), { topic: 'mixed', capture_rounds: 7 });
  assert.deepEqual(sanitizeOptions({ topic: 'nonsense', capture_rounds: 99 }), { topic: 'mixed', capture_rounds: 7 });
  assert.deepEqual(sanitizeOptions({ topic: 'sports', capture_rounds: -4 }), { topic: 'sports', capture_rounds: 3 });
  assert.deepEqual(sanitizeOptions({ topic: 'history', capture_rounds: 4.4 }), { topic: 'history', capture_rounds: 4 });
  assert.deepEqual(sanitizeOptions({ capture_rounds: 'x' as never }), { topic: 'mixed', capture_rounds: 7 });

  for (const rounds of [3, 4, 5, 6, 7]) {
    for (const n of [2, 3, 4]) {
      for (let seed = 1; seed <= 40; seed++) {
        const e = new MatchEngine({ match_id: 'm', mode: 'FRIENDLY_ROOM', players: makeBots(n, 'hard', 5, new Rng(seed)), bank: QUESTION_BANK, seed, options: { capture_rounds: rounds } }, 0);
        const runner = new MatchRunner(e, seed);
        let now = 0;
        let asked = 0;
        let lastKey = '';
        let fought = false;
        while (e.state.phase !== 'MATCH_COMPLETE') {
          now += 250;
          runner.tick(now);
          assert.ok(now < 20 * 60_000, `${rounds} rounds, ${n} players, seed ${seed}: stuck in ${e.state.phase}`);
          if (e.state.phase === 'CAPTURE_QUESTION') {
            const key = `${e.state.round}:${e.state.step}`;
            if (key !== lastKey) asked++;
            lastKey = key;
          }
          if (e.state.phase === 'BATTLE_DUEL_MCQ') fought = true;
        }
        assert.ok(asked <= rounds, `${rounds} rounds: asked ${asked}`);
        assert.ok(asked >= Math.min(rounds, 3), `${rounds} rounds: only asked ${asked}`);
        assert.ok(fought, `${rounds} rounds, ${n} players, seed ${seed}: nobody ever fought`);
        // Fewer rounds than it takes to fill the map leave land neutral; seven fill it.
        if (rounds < 6) assert.ok(e.unclaimed().length > 0, `${rounds} rounds should leave neutral land`);
        if (rounds === 7) assert.equal(e.unclaimed().length, 0);
      }
    }
  }
});

test('rounds: empires cut off from each other by neutral land can still fight', () => {
  const e = new MatchEngine({ match_id: 'm', mode: 'FRIENDLY_ROOM', players: humans(2), bank: QUESTION_BANK, seed: 5 }, 0);
  const [a, b] = e.state.players.map((p) => p.faction);
  // Two lone castles on opposite sides of the world, nothing between them.
  const far = MAP_NODES.map((n) => n.id).sort((x, y) => distance(1, y) - distance(1, x));
  const t1 = e.territory(1);
  t1.owner_faction = a;
  t1.is_castle = true;
  const t2 = e.territory(far[0]);
  t2.owner_faction = b;
  t2.is_castle = true;
  const home = far[0];
  const extra = MAP_NODES.map((n) => n.id).find((id) => id !== 1 && id !== home && !areAdjacent(1, id) && !areAdjacent(home, id))!;
  e.territory(extra).owner_faction = b;
  assert.ok(!MAP_NODES[0].neighbors.some((n) => e.territory(n).owner_faction === b), 'set-up: no common border');
  assert.deepEqual(e.adjacentTargets(a), [extra], 'cut off: any enemy land that is not a castle');
  e.territory(extra).owner_faction = null;
  assert.deepEqual(e.adjacentTargets(a), [home], 'only a castle is left, so it is a legal target');
});

test('invitation links: build, and read back from a link, a deep link or a bare code', () => {
  assert.equal(inviteLink('ws://192.168.1.20:8787', 'K7M2P'), 'http://192.168.1.20:8787/j/K7M2P');
  assert.equal(inviteLink('wss://game.example.com/', 'K7M2P'), 'https://game.example.com/j/K7M2P');
  assert.deepEqual(parseInvite(' k7m2p '), { code: 'K7M2P' });
  assert.deepEqual(parseInvite('انضم إلى http://192.168.1.20:8787/j/K7M2P'), { code: 'K7M2P', server: 'ws://192.168.1.20:8787' });
  assert.deepEqual(parseInvite('https://game.example.com/j/k7m2p'), { code: 'K7M2P', server: 'wss://game.example.com' });
  assert.deepEqual(parseInvite('/j/K7M2P'), { code: 'K7M2P' });
  assert.deepEqual(parseInvite('saraa://join/K7M2P?server=ws%3A%2F%2F10.0.0.5%3A8787'), { code: 'K7M2P', server: 'ws://10.0.0.5:8787' });
  assert.equal(parseInvite('hello'), null);
  assert.equal(parseInvite('http://x.com/j/TOOLONGCODE'), null);
});

test('gold rewards scale with place and towers', () => {
  assert.equal(goldFor(1, 3, 0), 120);
  assert.equal(goldFor(3, 3, 2), 90);
  assert.equal(goldFor(2, 2, 0), 50);
});

test('XP: base only for the first 10 matches, official 80% example afterwards', () => {
  const input = { rank: 1, score: 800, totalScore: 1000, level: 4, beatenLevels: [4, 4], matchesBefore: 9, winStreakBefore: 3, undefeatedBefore: 3 };
  assert.equal(computeXp(input).total, 300);
  const x = computeXp({ ...input, matchesBefore: 10 });
  assert.equal(x.scoreRatio, 240);
  assert.equal(x.opponentLevel, 300);
  assert.equal(x.winStreak, 400);
  assert.equal(x.undefeated, 200);
  assert.equal(x.total, 300 + 240 + 300 + 400 + 200);
  const capped = computeXp({ ...input, matchesBefore: 50, winStreakBefore: 30, undefeatedBefore: 30 });
  assert.equal(capped.winStreak, 1000);
  assert.equal(capped.undefeated, 500);
  const lost = computeXp({ ...input, rank: 3, beatenLevels: [], matchesBefore: 50 });
  assert.equal(lost.newWinStreak + lost.newUndefeated + lost.opponentLevel, 0);
});

test('adventures regenerate one per 8 hours up to 5', () => {
  let e = spend({ count: 5, since: 0 }, 1000)!;
  assert.deepEqual(e, { count: 4, since: 1000 });
  assert.equal(regen(e, 1000 + REGEN_MS - 1).count, 4);
  assert.equal(regen(e, 1000 + REGEN_MS).count, 5);
  assert.equal(regen({ count: 0, since: 0 }, 2.5 * REGEN_MS).count, 2);
  assert.equal(spend({ count: 0, since: 0 }, 10), null);
});

test('weekly challenge rolls over on Wednesday and grants 5-15 chests', () => {
  const wed = Date.UTC(2026, 11, 9); // a Wednesday
  assert.equal(weekStart(wed + 5 * 86_400_000), wed);
  assert.equal(weekStart(wed - 1), wed - 7 * 86_400_000);
  const p = { ...newProfile('i', 's', wed), week: { start: wed, xp: 2600 } };
  const rolled = roll(p, wed + 7 * 86_400_000);
  assert.equal(rolled.week.xp, 0);
  assert.equal(rolled.pendingChests!.left, 10);
});

test('applying a finished match updates the profile and levels up', () => {
  const e = make(81, makeBots(3, 'medium', 1, new Rng(2)));
  const runner = new MatchRunner(e, 81);
  let now = 0;
  while (e.state.phase !== 'MATCH_COMPLETE') runner.tick((now += 250));
  const winner = e.state.ranking![0];
  const { profile, reward } = applyMatch(newProfile('i', 's', 0), buildView(e, winner, now), now);
  assert.equal(reward.rank, 1);
  assert.equal(profile.totalXp, 300);
  assert.equal(profile.level, 2);
  assert.equal(profile.xp, 0);
  assert.equal(profile.badges.world_champion, 1);
  assert.equal(profile.gold, newProfile('i', 's', 0).gold + reward.gold);
});
