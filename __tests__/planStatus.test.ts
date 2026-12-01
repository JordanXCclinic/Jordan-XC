import { localDateKey } from '../lib/format';
import { nextWeekStatus, planCheck, runsPerPlan, thisWeekStatus } from '../lib/planStatus';

// Sunday 22 November 2026: next week is Monday the 23rd.
const today = new Date(2026, 10, 22, 15, 0);
const day = (week_number: number, day_of_week: number) => ({ week_number, day_of_week });

describe('nextWeekStatus', () => {
  it('is ready once all seven days of next week are written, rest days included', () => {
    const status = nextWeekStatus('2026-11-09', [1, 2, 3, 4, 5, 6, 7].map((d) => day(3, d)), today);
    expect(status).toMatchObject({ kind: 'week', week: 3, filled: 7, state: 'ready' });
    if (status.kind === 'week') expect(localDateKey(status.monday)).toBe('2026-11-23');
  });

  it('is partly written with some days, and empty with none', () => {
    expect(nextWeekStatus('2026-11-09', [day(3, 1), day(3, 3), day(2, 2)], today)).toMatchObject({
      state: 'partial',
      filled: 2,
    });
    // Only this week is written: next week is still empty.
    expect(nextWeekStatus('2026-11-09', [1, 2, 3, 4, 5, 6, 7].map((d) => day(2, d)), today)).toMatchObject({
      state: 'empty',
      filled: 0,
    });
  });

  it('counts a day once, even with two entries for it', () => {
    expect(nextWeekStatus('2026-11-09', [day(3, 1), day(3, 1)], today)).toMatchObject({ filled: 1 });
  });

  it('looks at week 1 when the plan starts next week, and says so when it starts later', () => {
    expect(nextWeekStatus('2026-11-23', [day(1, 1)], today)).toMatchObject({ kind: 'week', week: 1 });
    expect(nextWeekStatus('2026-12-07', [], today)).toEqual({ kind: 'later' });
    expect(nextWeekStatus(null, [], today)).toEqual({ kind: 'no-start' });
  });

  it('on a Monday, means the week after this one', () => {
    const monday = new Date(2026, 10, 23, 9, 0);
    expect(nextWeekStatus('2026-11-09', [day(4, 1)], monday)).toMatchObject({ week: 4, filled: 1 });
  });
});

describe('planCheck', () => {
  it('shows every mark for next week on Saturday and Sunday', () => {
    expect(planCheck(new Date(2026, 10, 28, 9, 0))).toEqual({ week: 'next', marks: 'all' }); // Saturday
    expect(planCheck(new Date(2026, 10, 29, 21, 0))).toEqual({ week: 'next', marks: 'all' }); // Sunday
  });

  it('shows only the green check, for the week under way, Monday to Friday', () => {
    expect(planCheck(new Date(2026, 10, 30, 7, 0))).toEqual({ week: 'this', marks: 'done' }); // Monday
    expect(planCheck(new Date(2026, 11, 4, 18, 0))).toEqual({ week: 'this', marks: 'done' }); // Friday
  });
});

describe('thisWeekStatus', () => {
  it('on a Monday, is the week that began that day: the one Sunday called next week', () => {
    // Week 1 is Nov 9-15, so the week of Monday Nov 30 is week 4.
    const workouts = [1, 2, 3].map((d) => day(4, d));
    const sunday = new Date(2026, 10, 29, 20, 0);
    const monday = new Date(2026, 10, 30, 8, 0);
    expect(nextWeekStatus('2026-11-09', workouts, sunday)).toMatchObject({ week: 4, filled: 3 });
    expect(thisWeekStatus('2026-11-09', workouts, monday)).toMatchObject({ week: 4, filled: 3, state: 'partial' });
  });
});

describe('runsPerPlan', () => {
  it('adds up the runs of each plan\'s runners, and is zero for a plan nobody is on', () => {
    const runs = [{ athlete_id: 'jack' }, { athlete_id: 'jack' }, { athlete_id: 'emmy' }, { athlete_id: 'henry' }];
    expect(
      runsPerPlan(
        [
          { id: 'clinic', athleteIds: ['jack', 'emmy', 'reese'] },
          { id: 'henry', athleteIds: ['henry'] },
          { id: 'draft', athleteIds: [] },
        ],
        runs
      )
    ).toEqual({ clinic: 3, henry: 1, draft: 0 });
  });
});
