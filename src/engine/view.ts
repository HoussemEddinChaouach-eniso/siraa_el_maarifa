import type { MatchEngine } from './engine';
import type { MatchOptions } from './topics';
import { TIMING } from './rules';
import type { Answer, DuelOutcome, Faction, GameEvent, Mode, Phase, PlayerStats, Powerups, Territory, Attack } from './types';

export interface PlayerView {
  player_id: string;
  display_name: string;
  faction: Faction;
  is_bot: boolean;
  level: number;
  score: number;
  castle_node_id: number;
  castle_hp: number;
  eliminated: boolean;
  /** Only the viewer's own inventory and purse are filled in. */
  powerups: Partial<Powerups>;
  gold: number | null;
}

export interface QuestionView {
  id: string;
  kind: 'mcq' | 'estimate';
  text: string;
  options: string[];
  participants: Faction[];
  answered: Faction[];
  stage: 'open' | 'reveal';
  remaining_ms: number;
  total_ms: number;
  your_answer: number | null;
  hidden: number[];
  audience: number[] | null;
  hint: [number, number] | null;
  frozen: boolean;
  /** Present only during the reveal. */
  reveal: null | {
    correct: number;
    answers: Partial<Record<Faction, Answer>>;
    ranking: Faction[];
    outcome: DuelOutcome | null;
  };
}

/** Redacted snapshot for one seat. Field names follow SaifAlmarifaMatchState (spec section 7). */
export interface MatchView {
  match_id: string;
  mode: Mode;
  options: MatchOptions;
  phase: Phase;
  round: number;
  turn_index: number;
  turn_order: Faction[];
  players: PlayerView[];
  territories: Territory[];
  active_question: QuestionView | null;
  you: Faction;
  active_faction: Faction | null;
  phase_remaining_ms: number;
  draft_queue: Faction[];
  attack: Attack | null;
  /** Tap targets for the viewer right now. */
  choices: number[];
  targeting_choices: number[];
  fortify_choices: number[];
  events: GameEvent[];
  result: null | {
    ranking: Faction[];
    stats: Record<Faction, PlayerStats>;
    question_ids: string[];
  };
}

export function buildView(engine: MatchEngine, you: Faction, now: number): MatchView {
  const s = engine.state;
  const me = engine.player(you);
  const active = engine.activeFaction();
  const mine = active === you;

  let question: QuestionView | null = null;
  const q = s.active_question;
  if (q) {
    const deadline = q.deadlines[you] ?? Math.max(...q.participants.map((f) => q.deadlines[f]!));
    question = {
      id: q.id,
      kind: q.kind,
      text: q.text,
      options: [...q.options],
      participants: [...q.participants],
      answered: q.participants.filter((f) => q.answers[f]),
      stage: q.stage,
      remaining_ms: Math.max(0, (q.stage === 'open' ? deadline : q.reveal_until) - now),
      total_ms: q.stage === 'open' ? TIMING.question + (q.frozen[you] ? TIMING.freezeBonus : 0) : TIMING.reveal,
      your_answer: q.answers[you]?.value ?? null,
      hidden: q.hidden[you] ?? [],
      audience: q.audience[you] ?? null,
      hint: q.hint[you] ?? null,
      frozen: !!q.frozen[you],
      reveal: q.stage === 'reveal' ? { correct: q.correct, answers: { ...q.answers }, ranking: [...q.ranking], outcome: q.outcome } : null,
    };
  }

  return {
    match_id: s.match_id,
    mode: s.mode,
    options: s.options,
    phase: s.phase,
    round: s.round,
    turn_index: Math.max(1, s.turn_index),
    turn_order: [...s.turn_order],
    players: s.players.map((p) => ({
      player_id: p.player_id,
      display_name: p.display_name,
      faction: p.faction,
      is_bot: p.is_bot,
      level: p.level,
      score: p.score,
      castle_node_id: p.castle_node_id,
      castle_hp: p.castle_hp,
      eliminated: p.eliminated,
      powerups: p.faction === you ? { ...p.powerups } : {},
      gold: p.faction === you ? p.gold : null,
    })),
    territories: s.territories.map((t) => ({ ...t })),
    active_question: question,
    you,
    active_faction: active,
    phase_remaining_ms: q ? 0 : Math.max(0, s.phase_deadline - now),
    draft_queue: [...s.draft_queue],
    attack: s.attack ? { ...s.attack } : null,
    choices:
      mine && s.phase === 'CASTLE_DRAFT'
        ? engine.castleChoices()
        : mine && s.phase === 'CAPTURE_DRAFT'
          ? engine.captureChoices(you)
          : mine && s.phase === 'BATTLE_TARGET_SELECT'
            ? engine.adjacentTargets(you)
            : [],
    targeting_choices: mine && s.phase === 'BATTLE_TARGET_SELECT' && engine.canUse(you, 'targeting_tool', true) ? engine.targetingTargets(you) : [],
    fortify_choices:
      mine && s.phase === 'BATTLE_TARGET_SELECT' && engine.canUse(you, 'fortify', true)
        ? engine.owned(you).filter((t) => !t.fortified).map((t) => t.node_id)
        : [],
    events: [...s.events],
    result: s.ranking
      ? {
          ranking: [...s.ranking],
          stats: Object.fromEntries(s.players.map((p) => [p.faction, { ...p.stats }])) as Record<Faction, PlayerStats>,
          question_ids: [...s.used_questions],
        }
      : null,
  };
}
