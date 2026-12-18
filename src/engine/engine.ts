import { MAP_NODES, areAdjacent, distance, nodeById } from './map';
import { Rng } from './rng';
import { sanitizeOptions, type MatchOptions, type TopicChoice } from './topics';
import { BATTLE_ROUNDS, CASTLE_GAP, CASTLE_TOWERS, PICKS, POINTS, PRICE, TIMING, TURNS_PER_ROUND } from './rules';
import {
  FACTIONS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type Action,
  type ActiveQuestion,
  type Faction,
  type GameEvent,
  type MatchState,
  type Mode,
  type PlayerSetup,
  type PlayerState,
  type PowerupId,
  type QuestionBank,
  type Territory,
} from './types';

export interface EngineOptions {
  match_id: string;
  mode: Mode;
  players: PlayerSetup[];
  bank: QuestionBank;
  /** Custom parties: the topic to ask about and how many capture questions to play. */
  options?: Partial<MatchOptions>;
  seed: number;
  /** Question ids seen recently, skipped while fresh ones remain. */
  avoid?: string[];
}

/** The questions of one topic. A topic too thin to play a match on falls back to the whole bank. */
function onlyTopic(bank: QuestionBank, topic: TopicChoice): QuestionBank {
  if (topic === 'mixed') return bank;
  const mcq = bank.mcq.filter((q) => q.topic === topic);
  const estimate = bank.estimate.filter((q) => q.topic === topic);
  return { mcq: mcq.length >= 8 ? mcq : bank.mcq, estimate: estimate.length >= 8 ? estimate : bank.estimate };
}

/**
 * Authoritative, deterministic match state machine. All input goes through `apply` (player
 * actions) and `tick` (timeouts), both of which take the current time explicitly.
 */
export class MatchEngine {
  readonly state: MatchState;
  private readonly bank: QuestionBank;
  /** The whole bank: a themed match that runs out of its own questions borrows from here instead of repeating. */
  private readonly spare: QuestionBank;
  private readonly avoid: Set<string>;
  private readonly rng: Rng;
  private eventSeq = 0;
  /** The colours in play, in fixed order. */
  private readonly factions: Faction[];
  /** How the last capture question ranked the players; a pick its owner cannot use is handed down this order. */
  private pickOrder: Faction[] = [];

  constructor(opts: EngineOptions, now: number) {
    const n = opts.players.length;
    if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new Error('A match needs 2 to 4 players');
    const options = sanitizeOptions(opts.options);
    this.bank = onlyTopic(opts.bank, options.topic);
    this.spare = opts.bank;
    this.avoid = new Set(opts.avoid ?? []);
    this.rng = new Rng(opts.seed);

    const factions = this.rng.shuffle(FACTIONS).slice(0, n);
    const players: PlayerState[] = opts.players.map((p, i) => ({
      ...p,
      powerups: { ...p.powerups },
      faction: factions[i],
      score: 0,
      castle_node_id: 0,
      castle_hp: CASTLE_TOWERS,
      eliminated: false,
      defense_bonus: 0,
      stats: { towers_destroyed: 0, territories_lost: 0, duels_won: 0, response_ms: 0 },
    }));
    players.sort((a, b) => FACTIONS.indexOf(a.faction) - FACTIONS.indexOf(b.faction));
    this.factions = players.map((p) => p.faction);

    // Everything starts neutral: the opening castle question decides who builds where.
    const territories: Territory[] = MAP_NODES.map((node) => ({
      node_id: node.id,
      owner_faction: null,
      is_castle: false,
      tower_hp: 0,
      fortified: false,
      points: POINTS.claimed,
    }));

    this.state = {
      match_id: opts.match_id,
      mode: opts.mode,
      options,
      phase: 'LOBBY_MATCHMAKING',
      round: 1,
      turn_index: 1,
      turn_order: [...this.factions],
      players,
      territories,
      active_question: null,
      draft_queue: [],
      attack: null,
      phase_deadline: now + TIMING.intro,
      elimination_order: [],
      ranking: null,
      events: [],
      used_questions: [],
      step: 0,
      version: 1,
      rng_state: this.rng.state,
    };
    this.updateScores();
  }

  // ───────────────────────── queries ─────────────────────────

  player(f: Faction): PlayerState {
    return this.state.players.find((p) => p.faction === f)!;
  }

  territory(nodeId: number): Territory {
    return this.state.territories[nodeId - 1];
  }

  owned(f: Faction): Territory[] {
    return this.state.territories.filter((t) => t.owner_faction === f);
  }

  /** Who must act in the current pick / target phase. */
  activeFaction(): Faction | null {
    const s = this.state;
    if (s.phase === 'CAPTURE_DRAFT' || s.phase === 'CASTLE_DRAFT') return s.draft_queue[0] ?? null;
    if (s.phase === 'BATTLE_TARGET_SELECT') return this.turnFaction();
    return s.attack?.attacker ?? null;
  }

  unclaimed(): number[] {
    return this.state.territories.filter((t) => !t.owner_faction).map((t) => t.node_id);
  }

  /**
   * Where `f` may claim a land in the capture phase: free land that borders land it already holds (by land or sea
   * crossing), so every empire spreads outwards from its castle and never jumps. Empty when it is hemmed in.
   */
  captureChoices(f: Faction): number[] {
    const mine = this.owned(f).map((t) => t.node_id);
    return this.unclaimed().filter((id) => mine.some((m) => areAdjacent(m, id)));
  }

  /** Where the next castle may go: free land, and not on or beside another castle. */
  castleChoices(): number[] {
    const castles = this.state.territories.filter((t) => t.is_castle).map((t) => t.node_id);
    const free = this.unclaimed();
    const apart = free.filter((id) => castles.every((c) => distance(c, id) >= CASTLE_GAP));
    // The map is big enough that this never happens with four castles; fall back rather than ever stall.
    return apart.length ? apart : free;
  }

  /** Enemy nodes bordering anything `f` owns. */
  adjacentTargets(f: Faction): number[] {
    const mine = this.owned(f).map((t) => t.node_id);
    const enemy = this.state.territories.filter((t) => t.owner_faction && t.owner_faction !== f);
    const near = enemy.filter((t) => mine.some((m) => areAdjacent(m, t.node_id)));
    if (near.length > 0) return near.map((t) => t.node_id);
    // A short capture phase can leave the empires apart, with neutral land between them. Rather than skip the battle,
    // anyone cut off may strike any enemy land that is not a castle (a castle only if nothing else is left).
    const open = enemy.filter((t) => !t.is_castle);
    return (open.length ? open : enemy).map((t) => t.node_id);
  }

  /** Extra nodes the targeting tool opens up: non-castle enemy land that is out of reach. */
  targetingTargets(f: Faction): number[] {
    const near = new Set(this.adjacentTargets(f));
    return this.state.territories
      .filter((t) => t.owner_faction && t.owner_faction !== f && !t.is_castle && !near.has(t.node_id))
      .map((t) => t.node_id);
  }

  /** A skill can be used from stock, or bought on the spot when `buy` is set and the purse allows. */
  canUse(f: Faction, id: PowerupId, buy = false): boolean {
    const p = this.player(f);
    return !p.eliminated && (p.powerups[id] > 0 || (buy && p.gold >= PRICE[id]));
  }

  // ───────────────────────── input ─────────────────────────

  /** Returns null on success, otherwise a short reason code. */
  apply(action: Action, now: number): string | null {
    const error = this.dispatch(action, now);
    if (!error) this.commit();
    return error;
  }

  private dispatch(a: Action, now: number): string | null {
    const s = this.state;
    const p = this.player(a.faction);
    if (!p || p.eliminated) return 'not_in_match';

    switch (a.type) {
      case 'answer': {
        const q = s.active_question;
        if (!q || q.stage !== 'open' || !q.participants.includes(a.faction)) return 'not_your_turn';
        if (q.answers[a.faction]) return 'already_answered';
        if (now > q.deadlines[a.faction]! + TIMING.grace) return 'too_late';
        if (!Number.isFinite(a.value)) return 'bad_value';
        if (q.kind === 'mcq' && (!Number.isInteger(a.value) || a.value < 0 || a.value > 3 || q.hidden[a.faction]?.includes(a.value))) return 'bad_value';
        q.answers[a.faction] = { value: a.value, elapsed_ms: Math.max(0, Math.round(now - q.started_at)) };
        if (q.participants.every((f) => q.answers[f])) this.resolveQuestion(now);
        return null;
      }

      case 'pick': {
        const castle = s.phase === 'CASTLE_DRAFT';
        if ((s.phase !== 'CAPTURE_DRAFT' && !castle) || s.draft_queue[0] !== a.faction) return 'not_your_turn';
        if (now > s.phase_deadline + TIMING.grace) return 'too_late';
        if (!(castle ? this.castleChoices() : this.captureChoices(a.faction)).includes(a.node_id)) return 'invalid_node';
        if (castle) this.placeCastle(a.faction, a.node_id, now);
        else this.claim(a.faction, a.node_id, now);
        return null;
      }

      case 'attack': {
        if (s.phase !== 'BATTLE_TARGET_SELECT' || this.turnFaction() !== a.faction) return 'not_your_turn';
        if (now > s.phase_deadline + TIMING.grace) return 'too_late';
        if (!this.adjacentTargets(a.faction).includes(a.node_id)) {
          if (!a.use_targeting || !this.targetingTargets(a.faction).includes(a.node_id)) return 'invalid_node';
          if (!this.canUse(a.faction, 'targeting_tool', a.buy)) return 'powerup_unavailable';
          this.pay(a.faction, 'targeting_tool');
          this.log({ kind: 'targeting', actor: a.faction, node_id: a.node_id });
        }
        this.startAttack(a.faction, a.node_id, now);
        return null;
      }

      case 'fortify': {
        if (s.phase !== 'BATTLE_TARGET_SELECT' || this.turnFaction() !== a.faction) return 'not_your_turn';
        const t = this.state.territories[a.node_id - 1];
        if (!t || t.owner_faction !== a.faction || t.fortified) return 'invalid_node';
        if (!this.canUse(a.faction, 'fortify', a.buy)) return 'powerup_unavailable';
        this.pay(a.faction, 'fortify');
        t.fortified = true;
        this.log({ kind: 'fortify', actor: a.faction, node_id: a.node_id });
        return null;
      }

      case 'powerup': {
        const q = s.active_question;
        if (!q || q.stage !== 'open' || !q.participants.includes(a.faction) || q.answers[a.faction]) return 'not_your_turn';
        if (now > q.deadlines[a.faction]!) return 'too_late';
        if (!this.canUse(a.faction, a.powerup, a.buy)) return 'powerup_unavailable';

        if (a.powerup === 'fifty_fifty') {
          if (q.kind !== 'mcq' || q.hidden[a.faction]) return 'not_applicable';
          const wrong = [0, 1, 2, 3].filter((i) => i !== q.correct);
          q.hidden[a.faction] = this.rng.shuffle(wrong).slice(0, 2);
          // A poll taken earlier is redistributed over the two options that remain.
          if (q.audience[a.faction]) q.audience[a.faction] = this.poll(q, a.faction);
        } else if (a.powerup === 'ask_audience') {
          if (q.kind !== 'mcq' || q.audience[a.faction]) return 'not_applicable';
          q.audience[a.faction] = this.poll(q, a.faction);
        } else if (q.kind === 'mcq') {
          if (q.frozen[a.faction]) return 'not_applicable';
          q.frozen[a.faction] = true;
          q.deadlines[a.faction]! += TIMING.freezeBonus;
        } else {
          if (q.hint[a.faction]) return 'not_applicable';
          q.hint[a.faction] = this.sageRange(q);
        }
        this.pay(a.faction, a.powerup);
        return null;
      }
    }
    return 'unknown_action';
  }

  /** Advance timers. Returns true when something changed. */
  tick(now: number): boolean {
    const s = this.state;
    const q = s.active_question;

    if (q) {
      if (q.stage === 'open') {
        const waiting = q.participants.filter((f) => !q.answers[f]);
        if (!waiting.every((f) => now > q.deadlines[f]! + TIMING.grace)) return false;
        this.resolveQuestion(now);
      } else {
        if (now < q.reveal_until) return false;
        this.afterReveal(now);
      }
      this.commit();
      return true;
    }

    if (s.phase === 'MATCH_COMPLETE') return false;
    const grace = s.phase === 'LOBBY_MATCHMAKING' ? 0 : TIMING.grace;
    if (now < s.phase_deadline + grace) return false;

    if (s.phase === 'LOBBY_MATCHMAKING') {
      this.startCastleQuestion(now);
    } else if (s.phase === 'CASTLE_DRAFT') {
      this.placeCastle(s.draft_queue[0], this.rng.pick(this.castleChoices()), now);
    } else if (s.phase === 'CAPTURE_DRAFT') {
      this.claim(s.draft_queue[0], this.rng.pick(this.captureChoices(s.draft_queue[0])), now);
    } else if (s.phase === 'BATTLE_TARGET_SELECT') {
      const f = this.turnFaction();
      this.startAttack(f, this.rng.pick(this.adjacentTargets(f)), now);
    }
    this.commit();
    return true;
  }

  // ───────────────────────── capture phase ─────────────────────────

  // ───────────────────────── castle phase ─────────────────────────

  /** The match opens with one estimation question for everyone: the ranking is the order of building castles. */
  private startCastleQuestion(now: number) {
    const s = this.state;
    s.phase = 'CASTLE_QUESTION';
    s.round = 1;
    s.turn_index = 1;
    s.active_question = this.estimateQuestion([...this.factions], now);
    s.step++;
  }

  private placeCastle(f: Faction, nodeId: number, now: number) {
    const s = this.state;
    const t = this.territory(nodeId);
    t.owner_faction = f;
    t.is_castle = true;
    t.tower_hp = CASTLE_TOWERS;
    t.points = POINTS.castle;
    this.player(f).castle_node_id = nodeId;
    this.log({ kind: 'castle', actor: f, node_id: nodeId });
    s.draft_queue.shift();
    s.step++;
    this.updateScores();

    if (s.draft_queue.length > 0) {
      s.turn_index++;
      s.phase_deadline = now + TIMING.castlePick;
    } else {
      s.round = 1;
      this.startCaptureQuestion(now);
    }
  }

  // ───────────────────────── capture phase ─────────────────────────

  private startCaptureQuestion(now: number) {
    const s = this.state;
    s.phase = 'CAPTURE_QUESTION';
    s.turn_index = 1;
    s.active_question = this.estimateQuestion([...this.factions], now);
    s.step++;
  }

  private claim(f: Faction, nodeId: number, now: number) {
    const s = this.state;
    const t = this.territory(nodeId);
    t.owner_faction = f;
    t.points = POINTS.claimed;
    this.log({ kind: 'claim', actor: f, node_id: nodeId });
    s.draft_queue.shift();
    s.turn_index++;
    s.step++;
    this.updateScores();
    this.nextPick(now);
  }

  /**
   * Moves the capture phase on: the next pick in the queue, else the next question, else the battle. A pick whose
   * owner is hemmed in on every side (no free land borders theirs) is handed to the next player down the ranking who
   * can use it, so each question still hands out all its lands.
   */
  private nextPick(now: number) {
    const s = this.state;
    while (s.draft_queue.length > 0 && this.captureChoices(s.draft_queue[0]).length === 0) {
      const stuck = s.draft_queue.shift()!;
      const at = this.pickOrder.indexOf(stuck);
      const heir = [...this.pickOrder.slice(at + 1), ...this.pickOrder.slice(0, Math.max(0, at))].find((f) => this.captureChoices(f).length > 0);
      if (heir) s.draft_queue.unshift(heir);
    }
    if (s.draft_queue.length > 0 && this.unclaimed().length > 0) {
      s.phase = 'CAPTURE_DRAFT';
      s.phase_deadline = now + TIMING.draftPick;
    } else if (s.round < s.options.capture_rounds && this.unclaimed().length > 0) {
      s.round++;
      this.startCaptureQuestion(now);
    } else {
      s.round = 1;
      s.turn_index = 0;
      this.nextTurn(now);
    }
  }

  // ───────────────────────── battle phase ─────────────────────────

  /** The first attacker moves one seat along each round: R,G,B then G,B,R then B,R,G. */
  private orderFor(round: number): Faction[] {
    const k = (round - 1) % this.factions.length;
    return [...this.factions.slice(k), ...this.factions.slice(0, k)];
  }

  /** A round has 4 attacks; with fewer than 4 players the order cycles, so seats attack evenly. */
  private turnFaction(): Faction {
    return this.state.turn_order[(this.state.turn_index - 1) % this.factions.length];
  }

  private nextTurn(now: number) {
    const s = this.state;
    s.attack = null;
    s.active_question = null;
    s.draft_queue = [];
    for (;;) {
      if (s.elimination_order.length >= this.factions.length - 1) return this.complete();
      s.turn_index++;
      if (s.turn_index > TURNS_PER_ROUND) {
        if (s.round >= BATTLE_ROUNDS) {
          s.turn_index = TURNS_PER_ROUND;
          return this.complete();
        }
        s.round++;
        s.turn_index = 1;
      }
      s.turn_order = this.orderFor(s.round);
      const f = this.turnFaction();
      if (!this.player(f).eliminated && this.adjacentTargets(f).length > 0) break;
    }
    s.phase = 'BATTLE_TARGET_SELECT';
    s.phase_deadline = now + TIMING.targetSelect;
    s.step++;
  }

  private startAttack(f: Faction, nodeId: number, now: number) {
    const t = this.territory(nodeId);
    this.state.attack = { attacker: f, defender: t.owner_faction!, target_node: nodeId, siege: false };
    this.startDuel(now);
  }

  private startDuel(now: number) {
    const s = this.state;
    const { attacker, defender } = s.attack!;
    s.phase = 'BATTLE_DUEL_MCQ';
    s.active_question = this.mcqQuestion([attacker, defender], now);
    s.step++;
  }

  private startTiebreaker(now: number) {
    const s = this.state;
    const { attacker, defender } = s.attack!;
    s.phase = 'BATTLE_TIEBREAKER';
    s.active_question = this.estimateQuestion([attacker, defender], now);
    s.step++;
  }

  private resolveQuestion(now: number) {
    const s = this.state;
    const q = s.active_question!;
    q.stage = 'reveal';
    q.reveal_until = now + TIMING.reveal;
    for (const f of q.participants) {
      this.player(f).stats.response_ms += q.answers[f]?.elapsed_ms ?? TIMING.question;
    }

    if (q.kind === 'estimate') {
      q.ranking = this.rankEstimates(q);
      if (s.phase === 'BATTLE_TIEBREAKER') {
        const { attacker } = s.attack!;
        const attackerWins = q.ranking[0] === attacker && !!q.answers[attacker];
        q.outcome = attackerWins ? 'attacker' : 'defender';
        this.settleDuel(attackerWins);
      }
      return;
    }

    const { attacker, defender } = s.attack!;
    const attackerOk = q.answers[attacker]?.value === q.correct;
    const defenderOk = q.answers[defender]?.value === q.correct;
    if (attackerOk && defenderOk) {
      q.outcome = 'tiebreak';
    } else {
      q.outcome = attackerOk ? 'attacker' : 'defender';
      this.settleDuel(attackerOk);
    }
  }

  /** Smallest absolute error first, then fastest; no answer ranks last. */
  private rankEstimates(q: ActiveQuestion): Faction[] {
    const error = (f: Faction) => (q.answers[f] ? Math.round(Math.abs(q.answers[f]!.value - q.correct) * 1e6) / 1e6 : Infinity);
    const time = (f: Faction) => q.answers[f]?.elapsed_ms ?? Number.MAX_SAFE_INTEGER;
    return this.rng
      .shuffle(q.participants) // breaks the astronomically rare full tie without favouring a colour
      .sort((a, b) => (error(a) === error(b) ? time(a) - time(b) : error(a) < error(b) ? -1 : 1));
  }

  private settleDuel(attackerWins: boolean) {
    const s = this.state;
    const attack = s.attack!;
    const attacker = this.player(attack.attacker);
    const defender = this.player(attack.defender);
    const t = this.territory(attack.target_node);
    attack.siege = false;

    if (!attackerWins) {
      defender.defense_bonus += POINTS.defense;
      defender.stats.duels_won++;
      this.log({ kind: 'defend', actor: defender.faction, target: attacker.faction, node_id: t.node_id });
    } else {
      attacker.stats.duels_won++;
      const event = { actor: attacker.faction, target: defender.faction, node_id: t.node_id };
      if (t.fortified) {
        t.fortified = false;
        attack.siege = t.is_castle;
        this.log({ kind: 'shield_broken', ...event });
      } else if (t.is_castle) {
        t.tower_hp--;
        defender.castle_hp = t.tower_hp;
        attacker.stats.towers_destroyed++;
        this.log({ kind: 'tower', ...event });
        if (t.tower_hp === 0) this.eliminate(defender, attacker);
        else attack.siege = true;
      } else {
        t.owner_faction = attacker.faction;
        t.points = t.points >= POINTS.captured ? POINTS.recaptured : POINTS.captured;
        defender.stats.territories_lost++;
        this.log({ kind: 'capture', ...event });
      }
    }
    this.updateScores();
  }

  private eliminate(loser: PlayerState, winner: PlayerState) {
    for (const t of this.owned(loser.faction)) {
      const wasCastle = t.is_castle;
      t.owner_faction = winner.faction;
      t.is_castle = false;
      t.tower_hp = 0;
      t.fortified = false;
      // The fallen castle keeps its 1000 points; everything else becomes a standard 300 region.
      t.points = wasCastle ? POINTS.castle : POINTS.eliminatedTransfer;
      loser.stats.territories_lost++;
    }
    loser.eliminated = true;
    loser.castle_hp = 0;
    this.state.elimination_order.push(loser.faction);
    this.log({ kind: 'eliminate', actor: winner.faction, target: loser.faction });
  }

  private afterReveal(now: number) {
    const s = this.state;
    const q = s.active_question!;
    s.active_question = null;

    if (s.phase === 'CASTLE_QUESTION') {
      s.phase = 'CASTLE_DRAFT';
      s.draft_queue = [...q.ranking];
      s.turn_index = 1;
      s.phase_deadline = now + TIMING.castlePick;
      s.step++;
    } else if (s.phase === 'CAPTURE_QUESTION') {
      this.pickOrder = [...q.ranking];
      s.draft_queue = q.ranking.flatMap((f, i) => Array<Faction>(PICKS[this.factions.length][i]).fill(f));
      s.turn_index = 1;
      s.step++;
      this.nextPick(now);
    } else if (q.outcome === 'tiebreak') {
      this.startTiebreaker(now);
    } else if (s.attack?.siege) {
      this.startDuel(now);
    } else {
      this.nextTurn(now);
    }
  }

  private complete() {
    const s = this.state;
    this.updateScores();
    s.phase = 'MATCH_COMPLETE';
    s.active_question = null;
    s.attack = null;
    s.ranking = [...s.players]
      .sort((a, b) => {
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        if (a.eliminated) return s.elimination_order.indexOf(b.faction) - s.elimination_order.indexOf(a.faction);
        return (
          b.score - a.score ||
          b.castle_hp - a.castle_hp ||
          this.owned(b.faction).length - this.owned(a.faction).length ||
          a.stats.response_ms - b.stats.response_ms
        );
      })
      .map((p) => p.faction);
    s.step++;
  }

  // ───────────────────────── helpers ─────────────────────────

  private updateScores() {
    for (const p of this.state.players) {
      p.score = p.defense_bonus + this.state.territories.reduce((sum, t) => sum + (t.owner_faction === p.faction ? t.points : 0), 0);
    }
  }

  private commit() {
    this.state.version++;
    this.state.rng_state = this.rng.state;
  }

  private log(e: Omit<GameEvent, 'seq'>) {
    this.state.events.push({ seq: ++this.eventSeq, ...e });
    if (this.state.events.length > 12) this.state.events.shift();
  }

  /** Takes one charge from stock, otherwise pays for it. Call only after every check has passed. */
  private pay(f: Faction, id: PowerupId) {
    const p = this.player(f);
    if (p.powerups[id] > 0) p.powerups[id]--;
    else p.gold -= PRICE[id];
  }

  /**
   * The next question: a fresh one from the topic, else any of the topic's not yet asked in this match, else another
   * topic's unasked question (only a themed match that has used up its own subject gets here), and a repeat as a last resort.
   */
  private draw<T extends { id: string }>(pool: T[], spare: T[] = pool): T {
    const used = new Set(this.state.used_questions);
    const unused = (list: T[]) => list.filter((q) => !used.has(q.id));
    const fresh = unused(pool).filter((q) => !this.avoid.has(q.id));
    const pick = fresh.length ? fresh : unused(pool).length ? unused(pool) : unused(spare);
    const q = this.rng.pick(pick.length ? pick : pool);
    this.state.used_questions.push(q.id);
    return q;
  }

  private blank(participants: Faction[], now: number) {
    return {
      participants,
      started_at: now,
      deadlines: Object.fromEntries(participants.map((f) => [f, now + TIMING.question])),
      answers: {},
      hidden: {},
      audience: {},
      hint: {},
      frozen: {},
      stage: 'open' as const,
      reveal_until: 0,
      ranking: [],
      outcome: null,
    };
  }

  private mcqQuestion(participants: Faction[], now: number): ActiveQuestion {
    const src = this.draw(this.bank.mcq, this.spare.mcq);
    const options = this.rng.shuffle(src.options);
    return {
      ...this.blank(participants, now),
      kind: 'mcq',
      id: src.id,
      text: src.text,
      options,
      correct: options.indexOf(src.options[0]),
      scale: 0,
      difficulty: src.difficulty,
    };
  }

  private estimateQuestion(participants: Faction[], now: number): ActiveQuestion {
    const src = this.draw(this.bank.estimate, this.spare.estimate);
    return {
      ...this.blank(participants, now),
      kind: 'estimate',
      id: src.id,
      text: src.text,
      options: [],
      correct: src.answer,
      scale: src.scale,
      difficulty: 2,
    };
  }

  /** Simulated crowd: usually leans to the right answer, less so on hard questions. */
  private poll(q: ActiveQuestion, f: Faction): number[] {
    const hidden = q.hidden[f] ?? [];
    const lean = q.difficulty === 1 ? 4 : q.difficulty === 2 ? 2.2 : 1.1;
    const weights = [0, 1, 2, 3].map((i) => (hidden.includes(i) ? 0 : 0.25 + this.rng.next() + (i === q.correct ? lean : 0)));
    const total = weights.reduce((a, b) => a + b, 0);
    const pct = weights.map((w) => Math.floor((w / total) * 100));
    pct[q.correct] += 100 - pct.reduce((a, b) => a + b, 0);
    return pct;
  }

  /** A range that contains the answer without being centred on it. */
  private sageRange(q: ActiveQuestion): [number, number] {
    const width = Math.max(2, Math.round(q.scale));
    const low = Math.floor(q.correct - this.rng.next() * width);
    const high = Math.ceil(low + width);
    return [q.correct >= 0 ? Math.max(0, low) : low, Math.max(high, Math.ceil(q.correct))];
  }
}

export const territoryName = (id: number): string => nodeById(id).name_ar;
