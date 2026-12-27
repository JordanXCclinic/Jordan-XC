import { supabase } from './supabase';
import { RUN_LIKE_COLUMNS, type RunLike } from './types';

/** Likes on these runs, grouped by run, oldest like first. */
export async function fetchLikes(logIds: readonly string[]): Promise<Record<string, RunLike[]>> {
  const byLog: Record<string, RunLike[]> = {};
  if (logIds.length === 0) return byLog;
  const { data } = await supabase
    .from('run_likes')
    .select(RUN_LIKE_COLUMNS)
    .in('log_id', [...logIds])
    .order('created_at');
  for (const like of (data as RunLike[] | null) ?? []) {
    (byLog[like.log_id] ??= []).push(like);
  }
  return byLog;
}

/** A coach's thumbs-up on a run. The database fills in the coach's name. */
export async function likeRun(logId: string, coachId: string): Promise<string | null> {
  const { error } = await supabase.from('run_likes').insert({ log_id: logId, coach_id: coachId });
  // Already liked, from another phone: that is the state the coach wanted.
  if (error && error.code !== '23505') return 'That like did not save. Try again.';
  return null;
}

export async function unlikeRun(logId: string, coachId: string): Promise<string | null> {
  const { error } = await supabase.from('run_likes').delete().eq('log_id', logId).eq('coach_id', coachId);
  return error ? 'That did not save. Try again.' : null;
}
