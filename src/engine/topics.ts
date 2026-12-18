/** What a match is about, and how long its land-grab lasts. Hosts of custom parties choose both. */
import { CAPTURE_CHALLENGES } from './rules';

/** The subject of a question. */
export type Topic = 'geography' | 'history' | 'science' | 'culture' | 'sports';
/** A host's choice: one subject, or all of them mixed. */
export type TopicChoice = Topic | 'mixed';

export const TOPIC_LIST: { id: TopicChoice; label: string; sub: string }[] = [
  { id: 'mixed', label: 'منوّعة', sub: 'أسئلة من كل المجالات' },
  { id: 'geography', label: 'جغرافيا', sub: 'بلدان وعواصم وجبال وأنهار' },
  { id: 'history', label: 'تاريخ', sub: 'قادة وحضارات وأحداث وتواريخ' },
  { id: 'science', label: 'علوم وتقنية', sub: 'فضاء وجسم الإنسان وحاسوب واختراعات' },
  { id: 'culture', label: 'ثقافة وأدب', sub: 'شعر وكتب وفنون ولغة وتراث' },
  { id: 'sports', label: 'رياضة', sub: 'كرة قدم وألعاب أولمبية وأبطال' },
];

export const topicLabel = (id: TopicChoice): string => TOPIC_LIST.find((t) => t.id === id)?.label ?? 'منوّعة';

export interface MatchOptions {
  topic: TopicChoice;
  /** Capture questions before the battle starts. Seven fill the whole map; fewer leave some land neutral. */
  capture_rounds: number;
}

export const MIN_CAPTURE_ROUNDS = 3;
export const MAX_CAPTURE_ROUNDS = CAPTURE_CHALLENGES;
export const DEFAULT_OPTIONS: MatchOptions = { topic: 'mixed', capture_rounds: CAPTURE_CHALLENGES };

/** Anything a client sends is coerced into range. */
export function sanitizeOptions(o: unknown): MatchOptions {
  const raw = (o ?? {}) as Partial<Record<keyof MatchOptions, unknown>>;
  const topic = TOPIC_LIST.some((t) => t.id === raw.topic) ? (raw.topic as TopicChoice) : DEFAULT_OPTIONS.topic;
  const n = typeof raw.capture_rounds === 'number' && Number.isFinite(raw.capture_rounds) ? Math.round(raw.capture_rounds) : DEFAULT_OPTIONS.capture_rounds;
  return { topic, capture_rounds: Math.min(MAX_CAPTURE_ROUNDS, Math.max(MIN_CAPTURE_ROUNDS, n)) };
}
