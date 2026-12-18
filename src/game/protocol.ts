/** Wire format between the app and the server (JSON over WebSocket). */
import type { XpBreakdown } from '../engine/progression';
import type { TopicChoice } from '../engine/topics';
import type { ClientAction, Powerups } from '../engine/types';
import type { MatchView } from '../engine/view';

export interface HelloPlayer {
  id: string;
  secret: string;
  name: string;
  country: string;
  level: number;
  matches: number;
  winStreak: number;
  undefeatedStreak: number;
  powerups: Powerups;
  gold: number;
}

export type Board = 'personal' | 'friends' | 'national' | 'global';
export type Period = 'weekly' | 'alltime';

export interface LeaderRow {
  rank: number;
  id: string;
  name: string;
  country: string;
  xp: number;
}

export interface RoomMember {
  id: string;
  name: string;
}

/** Players in a match: 2 is "1 vs 1", 3 is "1 vs 2", 4 is "1 vs 3". */
export type PartySize = 2 | 3 | 4;

/** What the host of a room decides. */
export interface PartyConfig {
  size: PartySize;
  topic: TopicChoice;
  /** Capture questions before the battle (3 to 7). */
  rounds: number;
  /** Open rooms are listed for anyone to join; closed ones need the code or link. */
  open: boolean;
}

/** One line of the list of open rooms. */
export interface OpenRoom {
  code: string;
  host: string;
  size: PartySize;
  players: number;
  topic: TopicChoice;
  rounds: number;
}

export type ClientMessage =
  | { t: 'hello'; player: HelloPlayer; resume: boolean }
  | { t: 'queue'; mode: 'STANDARD_ADVENTURE' | 'WEEKLY_CHALLENGE'; size?: PartySize }
  | ({ t: 'create_room' } & Partial<PartyConfig>)
  | { t: 'join_room'; code: string }
  | { t: 'room_size'; size: PartySize }
  | ({ t: 'room_config' } & Partial<PartyConfig>)
  | { t: 'list_rooms' }
  | { t: 'start_room' }
  | { t: 'action'; action: ClientAction }
  | { t: 'leave' }
  | { t: 'leaderboard'; board: Board; period: Period; friends: string[] };

export type ServerMessage =
  | { t: 'welcome'; resumed: boolean }
  | { t: 'queued'; players: number; size: PartySize; wait_ms: number }
  | ({ t: 'room'; code: string; members: RoomMember[]; host: boolean } & PartyConfig)
  | { t: 'rooms'; rooms: OpenRoom[] }
  | { t: 'state'; view: MatchView; xp?: XpBreakdown }
  | { t: 'leaderboard'; board: Board; period: Period; rows: LeaderRow[]; friendCount: number }
  | { t: 'error'; code: string };
