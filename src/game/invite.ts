/** Invitation links: a web address that opens the game, or just the five-letter code. */
import type { PartySize } from './protocol';

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SIZES: { size: PartySize; label: string; sub: string }[] = [
  { size: 2, label: '1 ضد 1', sub: 'مبارزة بين لاعبين' },
  { size: 3, label: '1 ضد 2', sub: 'ثلاثة لاعبين' },
  { size: 4, label: '1 ضد 3', sub: 'أربعة لاعبين' },
];

/** ws://host:8787 becomes http://host:8787/j/CODE (wss becomes https). */
export function inviteLink(serverUrl: string, code: string): string {
  const base = serverUrl.trim().replace(/^ws/i, 'http').replace(/\/+$/, '');
  return `${base}/j/${code}`;
}

/** Pulls a room code out of whatever a friend sent: a link, a deep link, or the bare code. */
export function parseInvite(text: string): { code: string; server?: string } | null {
  const raw = text.trim();
  if (/^[A-HJ-NP-Za-hj-np-z2-9]{5}$/.test(raw)) return { code: raw.toUpperCase() };
  const m = raw.match(/(?:\/j\/|\/join\/|[?&]code=)([A-HJ-NP-Za-hj-np-z2-9]{5})(?![A-Za-z0-9])/);
  if (!m) return null;
  const code = m[1].toUpperCase();
  const explicit = raw.match(/[?&]server=([^&#\s]+)/)?.[1];
  if (explicit) return { code, server: decodeURIComponent(explicit) };
  // A plain invitation link already says which server hosts the room: http://host:8787/j/CODE -> ws://host:8787.
  const web = raw.match(/(https?):\/\/([^/\s?#]+)\/j\/[A-Za-z0-9]{5}(?![A-Za-z0-9])/i);
  return web ? { code, server: `${web[1].toLowerCase() === 'https' ? 'wss' : 'ws'}://${web[2]}` } : { code };
}
