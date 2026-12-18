/** Shared types. This folder is pure TypeScript: the app and the server both run it. */
import type { MatchOptions, Topic } from './topics';

export type Faction = 'RED' | 'GREEN' | 'BLUE' | 'YELLOW';
export const FACTIONS: readonly Faction[] = ['RED', 'GREEN', 'BLUE', 'YELLOW'];
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export type Phase =
  | 'LOBBY_MATCHMAKING'
  | 'CASTLE_QUESTION'
  | 'CASTLE_DRAFT'
  | 'CAPTURE_QUESTION'
  | 'CAPTURE_DRAFT'
  | 'BATTLE_TARGET_SELECT'
  | 'BATTLE_DUEL_MCQ'
  | 'BATTLE_TIEBREAKER'
  | 'MATCH_COMPLETE';

export type Mode = 'STANDARD_ADVENTURE' | 'FRIENDLY_ROOM' | 'WEEKLY_CHALLENGE' | 'DUEL_1V1';

export type PowerupId = 'fifty_fifty' | 'ask_audience' | 'targeting_tool' | 'fortify' | 'time_freeze';
export type Powerups = Record<PowerupId, number>;

export type BotTier = 'easy' | 'medium' | 'hard';

export interface PlayerSetup {
  player_id: string;
  display_name: string;
  is_bot: boolean;
  level: number;
  powerups: Powerups;
  /** Gold the player brings; skills bought mid-match are paid from it. */
  gold: number;
  bot_tier?: BotTier;
}

export interface PlayerStats {
  towers_destroyed: number;
  territories_lost: number;
  duels_won: number;
  response_ms: number;
}

export interface PlayerState extends PlayerSetup {
  faction: Faction;
  score: number;
  /** 0 until the player has chosen where to build it (the opening castle question). */
  castle_node_id: number;
  castle_hp: number;
  eliminated: boolean;
  defense_bonus: number;
  stats: PlayerStats;
}

export interface Territory {
  node_id: number;
  owner_faction: Faction | null;
  is_castle: boolean;
  tower_hp: number;
  fortified: boolean;
  points: number;
}

/** In the bank the first option is always the correct one; the engine shuffles. */
export interface McqSource {
  id: string;
  topic: Topic;
  text: string;
  options: [string, string, string, string];
  difficulty: 1 | 2 | 3;
}

export interface EstimateSource {
  id: string;
  topic: Topic;
  text: string;
  answer: number;
  /** Typical size of a reasonable miss. Drives bot accuracy and the sage hint. */
  scale: number;
}

export interface QuestionBank {
  mcq: McqSource[];
  estimate: EstimateSource[];
}

export interface Answer {
  value: number;
  elapsed_ms: number;
}

export type DuelOutcome = 'attacker' | 'defender' | 'tiebreak';

export interface ActiveQuestion {
  kind: 'mcq' | 'estimate';
  id: string;
  text: string;
  options: string[];
  /** Option index for MCQ, the number itself for estimates. Never sent to clients before the reveal. */
  correct: number;
  scale: number;
  difficulty: number;
  participants: Faction[];
  started_at: number;
  deadlines: Partial<Record<Faction, number>>;
  answers: Partial<Record<Faction, Answer>>;
  hidden: Partial<Record<Faction, number[]>>;
  audience: Partial<Record<Faction, number[]>>;
  hint: Partial<Record<Faction, [number, number]>>;
  frozen: Partial<Record<Faction, boolean>>;
  stage: 'open' | 'reveal';
  reveal_until: number;
  ranking: Faction[];
  outcome: DuelOutcome | null;
}

export interface Attack {
  attacker: Faction;
  defender: Faction;
  target_node: number;
  siege: boolean;
}

export type EventKind =
  | 'castle'
  | 'claim'
  | 'capture'
  | 'defend'
  | 'tower'
  | 'shield_broken'
  | 'eliminate'
  | 'fortify'
  | 'targeting';

export interface GameEvent {
  seq: number;
  kind: EventKind;
  actor: Faction;
  target?: Faction;
  node_id?: number;
}

export interface MatchState {
  match_id: string;
  mode: Mode;
  options: MatchOptions;
  phase: Phase;
  round: number;
  turn_index: number;
  turn_order: Faction[];
  players: PlayerState[];
  territories: Territory[];
  active_question: ActiveQuestion | null;
  draft_queue: Faction[];
  attack: Attack | null;
  /** Deadline for the intro, draft and target-select phases (questions keep their own). */
  phase_deadline: number;
  elimination_order: Faction[];
  ranking: Faction[] | null;
  events: GameEvent[];
  used_questions: string[];
  /** Increments at every new decision point; bots plan at most one action per step. */
  step: number;
  /** Increments on every mutation; hosts broadcast when it changes. */
  version: number;
  rng_state: number;
}

export type Action =
  | { type: 'answer'; faction: Faction; value: number }
  | { type: 'pick'; faction: Faction; node_id: number }
  | { type: 'attack'; faction: Faction; node_id: number; use_targeting?: boolean; buy?: boolean }
  | { type: 'fortify'; faction: Faction; node_id: number; buy?: boolean }
  | { type: 'powerup'; faction: Faction; powerup: 'fifty_fifty' | 'ask_audience' | 'time_freeze'; buy?: boolean };

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
/** What a client may send: the server stamps the faction from the session. */
export type ClientAction = DistributiveOmit<Action, 'faction'>;
