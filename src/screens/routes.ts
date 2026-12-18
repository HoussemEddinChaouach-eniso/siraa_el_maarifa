import type { ClientMessage, PartySize } from '../game/protocol';
import type { MatchOptions } from '../engine/topics';
import type { Mode } from '../engine/types';

export type MatchSource =
  /** `party` is a friends' room played here with bots in the seats (the browser preview has no server). */
  | { kind: 'local'; mode: Mode; size: PartySize; party?: boolean; open?: boolean; options?: Partial<MatchOptions> }
  /** `server` overrides the saved address, for a friend's invitation that names its own server. */
  | { kind: 'online'; start: Extract<ClientMessage, { t: 'queue' | 'create_room' | 'join_room' }>; server?: string };

export type Route =
  | { name: 'home' }
  | { name: 'match'; source: MatchSource; key: number }
  | { name: 'friends'; invite?: { code: string; server?: string } }
  | { name: 'party' }
  | { name: 'weekly' | 'leaderboard' | 'badges' | 'shop' | 'settings' | 'help' };

export type Go = (route: Route) => void;

/** False in the browser preview build, which has no match server to talk to. */
export const ONLINE = process.env.EXPO_PUBLIC_PREVIEW !== '1';

export const play = (go: Go, source: MatchSource) => go({ name: 'match', source, key: Date.now() });

/** The format chosen on the home screen: 2 is "1 vs 1", 3 "1 vs 2", 4 "1 vs 3". */
export const DEFAULT_SIZE: PartySize = 3;
