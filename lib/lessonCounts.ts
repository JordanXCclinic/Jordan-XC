/**
 * How many people opened a Learn session, and how many marked it done, from
 * lesson_view_counts() (0041). Staff only; coaches' own views are left out.
 */
export type LessonCounts = {
  post_id: string;
  viewers: number;
  runners: number;
  parents: number;
  done: number;
};

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/**
 * The line under a session for the coach: "12 people viewed · 5 done", with
 * runners and parents split out when both looked: "12 people viewed (9
 * runners, 3 parents) · 5 done".
 */
export function lessonCountLine(counts: Pick<LessonCounts, 'viewers' | 'runners' | 'parents' | 'done'> | null | undefined): string {
  if (!counts || counts.viewers === 0) {
    return counts?.done ? `No views yet · ${counts.done} done` : 'No views yet';
  }
  const split =
    counts.runners > 0 && counts.parents > 0
      ? ` (${counts.runners} ${counts.runners === 1 ? 'runner' : 'runners'}, ${counts.parents} ${counts.parents === 1 ? 'parent' : 'parents'})`
      : '';
  return `${people(counts.viewers)} viewed${split} · ${counts.done} done`;
}
