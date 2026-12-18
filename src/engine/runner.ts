import { planBot, type BotPlan } from './bots';
import type { MatchEngine } from './engine';
import { Rng } from './rng';

/** Drives one match: timers plus every bot seat. Call `tick` a few times a second. */
export class MatchRunner {
  private readonly rng: Rng;
  private plans = new Map<string, { at: number; plan: BotPlan } | null>();

  constructor(readonly engine: MatchEngine, seed: number) {
    this.rng = new Rng(seed ^ 0x5f3759df);
  }

  tick(now: number): void {
    this.engine.tick(now);
    for (const p of this.engine.state.players) {
      if (!p.is_bot) continue;
      const key = `${this.engine.state.step}:${p.faction}`;
      const entry = this.plans.get(key);
      if (entry === undefined) {
        const plan = planBot(this.engine, p.faction, this.rng, now);
        if (plan) this.plans.set(key, { at: now + plan.delay, plan });
      } else if (entry && now >= entry.at) {
        this.plans.set(key, null);
        this.engine.apply(entry.plan.action, now);
      }
    }
  }
}
