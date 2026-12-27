import { firstName } from './format';
import type { RunLike } from './types';

/** "Coach Will", or "A coach" when the name was never filled in. */
export const coachLabel = (name: string | null | undefined): string => {
  const first = firstName(name);
  return first ? `Coach ${first}` : 'A coach';
};

/**
 * Who liked a run, in words: "Coach Will liked this", "Coach Will and Coach
 * Bela liked this", or "Coach Will and 2 others liked this". Null with no likes.
 */
export function likedLine(likes: readonly Pick<RunLike, 'coach_name'>[] | null | undefined): string | null {
  if (!likes || likes.length === 0) return null;
  const names = likes.map((like) => coachLabel(like.coach_name));
  if (names.length === 1) return `${names[0]} liked this`;
  if (names.length === 2) return `${names[0]} and ${names[1]} liked this`;
  return `${names[0]} and ${names.length - 1} others liked this`;
}
