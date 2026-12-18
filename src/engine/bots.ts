import type { MatchEngine } from './engine';
import { areAdjacent, distance, nodeById } from './map';
import type { Rng } from './rng';
import { TIMING } from './rules';
import type { Action, ActiveQuestion, BotTier, Faction } from './types';

const ACCURACY: Record<BotTier, number> = { easy: 0.45, medium: 0.62, hard: 0.78 };
const SPREAD: Record<BotTier, number> = { easy: 1.0, medium: 0.6, hard: 0.35 };

export interface BotPlan {
  delay: number;
  action: Action;
}

function answerFor(q: ActiveQuestion, tier: BotTier, rng: Rng): number {
  if (q.kind === 'mcq') {
    const p = Math.min(0.95, Math.max(0.15, ACCURACY[tier] - (q.difficulty - 2) * 0.15));
    return rng.next() < p ? q.correct : rng.pick([0, 1, 2, 3].filter((i) => i !== q.correct));
  }
  const guess = q.correct + rng.gaussian() * q.scale * SPREAD[tier];
  const rounded = Number.isInteger(q.correct) ? Math.round(guess) : Math.round(guess * 2) / 2;
  return q.correct >= 0 ? Math.max(0, rounded) : rounded;
}

/** What a bot in seat `f` would do next, and after how long. Null when it has nothing to do. */
export function planBot(engine: MatchEngine, f: Faction, rng: Rng, now: number): BotPlan | null {
  const s = engine.state;
  const me = engine.player(f);
  if (me.eliminated) return null;
  const tier = me.bot_tier ?? 'medium';
  const between = (a: number, b: number) => a + rng.next() * (b - a);

  const q = s.active_question;
  if (q) {
    if (q.stage !== 'open' || !q.participants.includes(f) || q.answers[f]) return null;
    const latest = q.deadlines[f]! - now - 300;
    return {
      delay: Math.min(latest, between(TIMING.botMinResponse, TIMING.botMaxResponse)),
      action: { type: 'answer', faction: f, value: answerFor(q, tier, rng) },
    };
  }

  if (s.phase === 'CASTLE_DRAFT' && s.draft_queue[0] === f) {
    // A good castle sits far from the others and has a few neighbours to grow into, but not a crowd of attackers.
    const castles = s.territories.filter((t) => t.is_castle).map((t) => t.node_id);
    const score = (id: number) => {
      const apart = castles.length ? Math.min(...castles.map((c) => distance(c, id))) : 3;
      return Math.min(apart, 4) * (tier === 'hard' ? 1.6 : 0.8) - Math.abs(nodeById(id).neighbors.length - 4) * 0.3 + rng.next() * (tier === 'hard' ? 1 : 2.5);
    };
    const best = engine.castleChoices().map((id) => ({ id, v: score(id) })).sort((a, b) => b.v - a.v)[0];
    return { delay: between(1200, 2500), action: { type: 'pick', faction: f, node_id: best.id } };
  }

  if (s.phase === 'CAPTURE_DRAFT' && s.draft_queue[0] === f) {
    const mine = engine.owned(f).map((t) => t.node_id);
    const home = me.castle_node_id;
    const enemyCastles = s.territories.filter((t) => t.is_castle && t.owner_faction !== f).map((t) => t.node_id);
    const score = (id: number) =>
      (areAdjacent(id, home) ? 3 : 0) +
      (mine.some((m) => areAdjacent(m, id)) ? 1 : 0) +
      (tier !== 'easy' && enemyCastles.some((c) => areAdjacent(c, id)) ? 2 : 0) +
      rng.next() * 2;
    const best = engine.captureChoices(f).map((id) => ({ id, v: score(id) })).sort((a, b) => b.v - a.v)[0];
    return { delay: between(900, 2000), action: { type: 'pick', faction: f, node_id: best.id } };
  }

  if (s.phase === 'BATTLE_TARGET_SELECT' && engine.activeFaction() === f) {
    const leader = Math.max(...s.players.filter((p) => p.faction !== f).map((p) => p.score));
    const score = (id: number) => {
      const t = engine.territory(id);
      const owner = engine.player(t.owner_faction!);
      return (
        (t.is_castle ? (tier === 'easy' ? 1 : 2 + (3 - t.tower_hp) * 1.5) : t.points / 200) +
        (owner.score === leader ? 1 : 0) -
        (t.fortified ? 1.5 : 0) +
        rng.next() * (tier === 'hard' ? 1.5 : 3)
      );
    };
    const best = engine.adjacentTargets(f).map((id) => ({ id, v: score(id) })).sort((a, b) => b.v - a.v)[0];
    return { delay: between(1500, 3000), action: { type: 'attack', faction: f, node_id: best.id } };
  }

  return null;
}
