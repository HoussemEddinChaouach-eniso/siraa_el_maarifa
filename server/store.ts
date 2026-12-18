/** Leaderboard persistence: one JSON file. Swap for a database before running this at scale. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { weekStart } from '../src/engine/progression';
import type { Board, HelloPlayer, LeaderRow, Period } from '../src/game/protocol';

interface Entry {
  name: string;
  country: string;
  secretHash: string;
  week: number;
  weeklyXp: number;
  baseXp: number;
}

export class Store {
  private entries = new Map<string, Entry>();
  private dirty = false;

  constructor(private readonly file: string) {
    if (existsSync(file)) this.entries = new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8'))));
  }

  /** Binds an id to its secret on first sight; false if someone else claims the id. */
  claim(p: HelloPlayer): boolean {
    const secretHash = createHash('sha256').update(p.secret).digest('hex');
    const e = this.entries.get(p.id);
    if (e && e.secretHash !== secretHash) return false;
    this.entries.set(p.id, { week: 0, weeklyXp: 0, baseXp: 0, ...e, name: p.name, country: p.country, secretHash });
    this.dirty = true;
    return true;
  }

  record(id: string, totalXp: number, baseXp: number, now: number) {
    const e = this.entries.get(id);
    if (!e) return;
    const week = weekStart(now);
    e.weeklyXp = (e.week === week ? e.weeklyXp : 0) + totalXp;
    e.week = week;
    e.baseXp += baseXp;
    this.dirty = true;
  }

  board(you: string, board: Board, period: Period, friends: string[], now: number): LeaderRow[] {
    const week = weekStart(now);
    const country = this.entries.get(you)?.country;
    const ranked = [...this.entries]
      .map(([id, e]) => ({ id, name: e.name, country: e.country, xp: period === 'alltime' ? e.baseXp : e.week === week ? e.weeklyXp : 0 }))
      .filter((r) => r.xp > 0 || r.id === you)
      .filter((r) => board !== 'national' || r.country === country)
      .filter((r) => board !== 'friends' || r.id === you || friends.includes(r.id))
      .sort((a, b) => b.xp - a.xp)
      .map((r, i) => ({ rank: i + 1, ...r }));
    if (board !== 'personal') return ranked.slice(0, 50);
    const at = ranked.findIndex((r) => r.id === you);
    return at < 0 ? [] : ranked.slice(Math.max(0, at - 4), at + 5);
  }

  flush() {
    if (!this.dirty) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(Object.fromEntries(this.entries)));
    renameSync(`${this.file}.tmp`, this.file);
    this.dirty = false;
  }
}
