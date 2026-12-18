import type { Rng } from './rng';
import type { BotTier, PlayerSetup } from './types';

const BOT_NAMES = ['سندباد', 'ابن بطوطة', 'شهرزاد', 'الخوارزمي', 'زرقاء اليمامة', 'عليسة', 'حنبعل', 'ابن الهيثم', 'الإدريسي', 'فاطمة الفهرية', 'ابن ماجد', 'مريم الأسطرلابي'];

export function makeBots(count: number, tier: BotTier, level: number, rng: Rng): PlayerSetup[] {
  const spread = tier === 'easy' ? -1 : tier === 'hard' ? 2 : 0;
  return rng
    .shuffle(BOT_NAMES)
    .slice(0, count)
    .map((name, i) => ({
      player_id: `bot-${i}-${rng.int(1e9)}`,
      display_name: name,
      is_bot: true,
      bot_tier: tier,
      level: Math.max(1, level + spread + rng.int(3) - 1),
      powerups: { fifty_fifty: 0, ask_audience: 0, targeting_tool: 0, fortify: 0, time_freeze: 0 },
      gold: 0,
    }));
}
