import type { PowerupId } from './types';

export const TIMING = {
  matchmaking: 12_000,
  intro: 4_000,
  question: 15_000,
  draftPick: 10_000,
  /** Placing a castle is the big decision of the match: a little longer than picking a land. */
  castlePick: 15_000,
  targetSelect: 12_000,
  reveal: 4_500,
  freezeBonus: 5_000,
  /** Accept answers slightly after the visible deadline to absorb network and frame delay. */
  grace: 600,
  botMinResponse: 2_500,
  botMaxResponse: 8_500,
} as const;

export const POINTS = {
  claimed: 200,
  captured: 300,
  recaptured: 400,
  eliminatedTransfer: 300,
  castle: 1000,
  defense: 100,
} as const;

/**
 * Capture questions go on until every land is taken (earlier if it fills sooner). Each question hands out 3 lands,
 * so the 20, 19 or 18 free lands of a 2, 3 or 4 player match take 7, 7 or 6 questions: 7 is the cap.
 */
export const CAPTURE_CHALLENGES = 7;
/** Lands the 1st, 2nd, ... placed player picks after a capture question, by number of players. */
export const PICKS: Record<number, number[]> = { 2: [2, 1], 3: [2, 1, 0], 4: [2, 1, 0, 0] };
/** A castle may not be built on, or right next to, another castle: at least this many hops apart. */
export const CASTLE_GAP = 2;
export const BATTLE_ROUNDS = 3;
export const TURNS_PER_ROUND = 4;
export const CASTLE_TOWERS = 3;

export const UNLOCK_LEVEL: Record<PowerupId, number> = {
  fifty_fifty: 1,
  time_freeze: 1,
  ask_audience: 6,
  targeting_tool: 7,
  fortify: 8,
};

/** What a skill costs in gold when bought from the shop or in the middle of a match. */
export const PRICE: Record<PowerupId, number> = {
  fifty_fifty: 60,
  time_freeze: 50,
  ask_audience: 80,
  targeting_tool: 120,
  fortify: 150,
};

/** Gold for a finished match, by place and number of players. */
export const GOLD_BY_PLACE = [120, 80, 50, 30] as const;
export const GOLD_PER_TOWER = 20;
export const START_GOLD = 300;
