/** XP, levels, adventures (energy), badges and the weekly challenge. Pure functions. */
import type { MatchView } from './view';
import { GOLD_BY_PLACE, GOLD_PER_TOWER, START_GOLD, UNLOCK_LEVEL } from './rules';
import type { Rng } from './rng';
import type { PowerupId, Powerups } from './types';

// ───────────────────────── XP ─────────────────────────

/** Base XP by place, for 2, 3 and 4 players. */
export const BASE_XP: Record<number, readonly number[]> = { 2: [300, 100], 3: [300, 200, 100], 4: [300, 200, 100, 50] };
export const BONUS_AFTER_MATCHES = 10;

export interface XpInput {
  rank: number;
  /** Players in the match (2 to 4). Defaults to 3. */
  players?: number;
  score: number;
  totalScore: number;
  level: number;
  /** Levels of the opponents who finished below you. */
  beatenLevels: number[];
  matchesBefore: number;
  winStreakBefore: number;
  undefeatedBefore: number;
}

export interface XpBreakdown {
  base: number;
  scoreRatio: number;
  opponentLevel: number;
  winStreak: number;
  undefeated: number;
  total: number;
  newWinStreak: number;
  newUndefeated: number;
}

export function computeXp(i: XpInput): XpBreakdown {
  const n = i.players ?? 3;
  const base = BASE_XP[n][i.rank - 1];
  const newWinStreak = i.rank === 1 ? i.winStreakBefore + 1 : 0;
  const newUndefeated = i.rank < n ? i.undefeatedBefore + 1 : 0;
  const bonus = i.matchesBefore >= BONUS_AFTER_MATCHES;

  const ratio = i.beatenLevels.length
    ? Math.min(2, i.beatenLevels.reduce((a, b) => a + b, 0) / i.beatenLevels.length / Math.max(1, i.level))
    : 0;
  const scoreRatio = bonus && i.totalScore > 0 ? Math.round(base * (i.score / i.totalScore)) : 0;
  const opponentLevel = bonus ? Math.round(base * ratio) : 0;
  const winStreak = bonus ? Math.min(newWinStreak, 10) * 100 : 0;
  const undefeated = bonus ? Math.min(newUndefeated, 10) * 50 : 0;

  return {
    base, scoreRatio, opponentLevel, winStreak, undefeated,
    total: base + scoreRatio + opponentLevel + winStreak + undefeated,
    newWinStreak, newUndefeated,
  };
}

/** XP needed to go from `level` to the next one. */
export const xpToNext = (level: number): number => 300 + 200 * (level - 1);

// ───────────────────────── Adventures ─────────────────────────

export const MAX_ADVENTURES = 5;
export const REGEN_MS = 8 * 60 * 60 * 1000;

export interface Energy {
  count: number;
  /** When the current regeneration period started. */
  since: number;
}

export function regen(e: Energy, now: number): Energy {
  if (e.count >= MAX_ADVENTURES) return { count: e.count, since: now };
  const gained = Math.max(0, Math.floor((now - e.since) / REGEN_MS));
  const count = Math.min(MAX_ADVENTURES, e.count + gained);
  return { count, since: count >= MAX_ADVENTURES ? now : e.since + gained * REGEN_MS };
}

export const msToNextAdventure = (e: Energy, now: number): number =>
  e.count >= MAX_ADVENTURES ? 0 : Math.max(0, e.since + REGEN_MS - now);

export function spend(e: Energy, now: number): Energy | null {
  const r = regen(e, now);
  if (r.count <= 0) return null;
  return { count: r.count - 1, since: r.count >= MAX_ADVENTURES ? now : r.since };
}

// ───────────────────────── Badges ─────────────────────────

export type BadgeId = 'invincible' | 'undefeated' | 'world_champion' | 'artillery' | 'xp_slayer' | 'xp_collector';

export const BADGE_TIERS = [1, 5, 10, 25, 50, 100, 250];

export const BADGES: { id: BadgeId; name: string; icon: string; how: string }[] = [
  { id: 'invincible', name: 'لا يُقهر', icon: '🛡️', how: 'فز بالمركز الأول دون أن تفقد أي منطقة' },
  { id: 'undefeated', name: 'لم يخسر', icon: '🔥', how: 'أكمل 5 مباريات متتالية دون المركز الأخير' },
  { id: 'world_champion', name: 'بطل العالم', icon: '👑', how: 'احتل المركز الأول في مباراة' },
  { id: 'artillery', name: 'المدفعية', icon: '💥', how: 'دمّر برجاً من قلاع الخصوم' },
  { id: 'xp_slayer', name: 'قاتل نقاط الخبرة', icon: '⚔️', how: 'اكسب 700 نقطة خبرة أو أكثر في مباراة واحدة' },
  { id: 'xp_collector', name: 'جامع نقاط الخبرة', icon: '💎', how: 'اجمع كل 1000 نقطة خبرة' },
];

export const badgeTier = (count: number): number => BADGE_TIERS.filter((t) => count >= t).length;

// ───────────────────────── Weekly challenge ─────────────────────────

const DAY = 86_400_000;

/** Weeks run Wednesday 00:00 UTC to the next Wednesday. */
export function weekStart(now: number): number {
  const day = Math.floor(now / DAY) * DAY;
  const sinceWednesday = (new Date(day).getUTCDay() - 3 + 7) % 7;
  return day - sinceWednesday * DAY;
}

export const weekEnd = (now: number): number => weekStart(now) + 7 * DAY;

export const chestCount = (weeklyXp: number): number => Math.min(15, Math.max(5, 5 + Math.floor(weeklyXp / 500)));

export type ChestReward =
  | { type: 'gold'; amount: number }
  | { type: 'adventure'; amount: number }
  | { type: 'powerup'; powerup: PowerupId; amount: number };

/** Gold for a finished match: by place, plus a bonus for every tower brought down. */
export function goldFor(rank: number, players: number, towers: number): number {
  const table = players === 2 ? [120, 50] : GOLD_BY_PLACE;
  return table[rank - 1] + GOLD_PER_TOWER * towers;
}

export function rollChest(rng: Rng, level: number): ChestReward {
  const r = rng.next();
  if (r < 0.45) return { type: 'gold', amount: 50 + 10 * rng.int(16) };
  if (r < 0.6) return { type: 'adventure', amount: 1 };
  const unlocked = (Object.keys(UNLOCK_LEVEL) as PowerupId[]).filter((p) => level >= UNLOCK_LEVEL[p]);
  return { type: 'powerup', powerup: rng.pick(unlocked), amount: 1 };
}

// ───────────────────────── Profile ─────────────────────────

export interface Profile {
  id: string;
  /** Proves to the server that a reconnecting client is the same player. Never shown to others. */
  secret: string;
  name: string;
  country: string;
  level: number;
  /** XP inside the current level. */
  xp: number;
  totalXp: number;
  totalBaseXp: number;
  matches: number;
  wins: number;
  winStreak: number;
  undefeatedStreak: number;
  energy: Energy;
  inventory: Powerups;
  gold: number;
  badges: Record<BadgeId, number>;
  week: { start: number; xp: number };
  /** A finished week whose chests have not all been opened. */
  pendingChests: { week: number; left: number } | null;
  weeklyBadges: number;
  friends: { id: string; name: string }[];
  seen: string[];
  /** Guards so an adventure is charged, and a reward granted, once per match. */
  lastPaidMatch?: string;
  lastRewardedMatch?: string;
}

export function newProfile(id: string, secret: string, now: number): Profile {
  return {
    id, secret, name: 'محارب', country: 'TN', level: 1, xp: 0, totalXp: 0, totalBaseXp: 0, matches: 0, wins: 0,
    winStreak: 0, undefeatedStreak: 0,
    energy: { count: MAX_ADVENTURES, since: now },
    inventory: { fifty_fifty: 3, time_freeze: 2, ask_audience: 0, targeting_tool: 0, fortify: 0 },
    gold: START_GOLD,
    badges: { invincible: 0, undefeated: 0, world_champion: 0, artillery: 0, xp_slayer: 0, xp_collector: 0 },
    week: { start: weekStart(now), xp: 0 },
    pendingChests: null, weeklyBadges: 0, friends: [], seen: [],
  };
}

/** Close out a finished week (earning chests) and refresh adventures. */
export function roll(p: Profile, now: number): Profile {
  const energy = regen(p.energy, now);
  const start = weekStart(now);
  if (p.week.start === start) return { ...p, energy };
  const pendingChests =
    p.week.xp > 0 ? { week: p.week.start, left: (p.pendingChests?.left ?? 0) + chestCount(p.week.xp) } : p.pendingChests;
  return { ...p, energy, pendingChests, week: { start, xp: 0 }, weeklyBadges: p.weeklyBadges + (p.week.xp > 0 ? 1 : 0) };
}

export interface MatchReward {
  rank: number;
  gold: number;
  xp: XpBreakdown;
  levelsGained: number;
  unlocked: PowerupId[];
  newTiers: BadgeId[];
}

export function xpInputFor(view: MatchView, p: Pick<Profile, 'level' | 'matches' | 'winStreak' | 'undefeatedStreak'>): XpInput {
  const ranking = view.result!.ranking;
  const rank = ranking.indexOf(view.you) + 1;
  const me = view.players.find((x) => x.faction === view.you)!;
  return {
    rank,
    players: view.players.length,
    score: me.score,
    totalScore: view.players.reduce((a, x) => a + x.score, 0),
    level: p.level,
    beatenLevels: ranking.slice(rank).map((f) => view.players.find((x) => x.faction === f)!.level),
    matchesBefore: p.matches,
    winStreakBefore: p.winStreak,
    undefeatedBefore: p.undefeatedStreak,
  };
}

/** Fold a finished match into the profile. `serverXp` overrides the local calculation for online play. */
export function applyMatch(profile: Profile, view: MatchView, now: number, serverXp?: XpBreakdown): { profile: Profile; reward: MatchReward } {
  const p = roll(profile, now);
  const result = view.result!;
  const input = xpInputFor(view, p);
  const xp = serverXp ?? computeXp(input);
  const stats = result.stats[view.you];
  const gold = goldFor(input.rank, view.players.length, stats.towers_destroyed);

  let level = p.level;
  let into = p.xp + xp.total;
  const inventory = { ...p.inventory };
  const unlocked: PowerupId[] = [];
  while (into >= xpToNext(level)) {
    into -= xpToNext(level);
    level++;
    for (const id of Object.keys(UNLOCK_LEVEL) as PowerupId[]) {
      if (UNLOCK_LEVEL[id] === level) {
        unlocked.push(id);
        inventory[id] += 3;
      } else if (level > UNLOCK_LEVEL[id]) inventory[id] += 1;
    }
  }
  const levelsGained = level - p.level;
  const energy = levelsGained ? { count: Math.max(p.energy.count, MAX_ADVENTURES), since: now } : p.energy;

  const totalXp = p.totalXp + xp.total;
  const badges = { ...p.badges };
  if (input.rank === 1) badges.world_champion++;
  if (input.rank === 1 && stats.territories_lost === 0) badges.invincible++;
  if (xp.newUndefeated > 0 && xp.newUndefeated % 5 === 0) badges.undefeated++;
  badges.artillery += stats.towers_destroyed;
  if (xp.total >= 700) badges.xp_slayer++;
  badges.xp_collector = Math.floor(totalXp / 1000);
  const newTiers = (Object.keys(badges) as BadgeId[]).filter((b) => badgeTier(badges[b]) > badgeTier(p.badges[b]));

  return {
    reward: { rank: input.rank, gold, xp, levelsGained, unlocked, newTiers },
    profile: {
      ...p,
      level, xp: into, totalXp,
      totalBaseXp: p.totalBaseXp + xp.base,
      matches: p.matches + 1,
      wins: p.wins + (input.rank === 1 ? 1 : 0),
      winStreak: xp.newWinStreak,
      undefeatedStreak: xp.newUndefeated,
      energy, inventory, badges, gold: p.gold + gold,
      week: { start: p.week.start, xp: p.week.xp + xp.total },
      seen: [...p.seen, ...result.question_ids].slice(-120),
    },
  };
}
