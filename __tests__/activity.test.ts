import { shiftDay, summarizeDay } from '../lib/activity';

describe('summarizeDay', () => {
  it('counts runs, runners once each, and the miles between them', () => {
    expect(
      summarizeDay([
        { athlete_id: 'a', distance_miles: 4 },
        { athlete_id: 'a', distance_miles: '2.5' },
        { athlete_id: 'b', distance_miles: null },
        { athlete_id: 'c', distance_miles: 3.25 },
      ])
    ).toEqual({ runs: 4, runners: 3, miles: 9.75 });
  });

  it('is all zeros for a day with no runs', () => {
    expect(summarizeDay([])).toEqual({ runs: 0, runners: 0, miles: 0 });
  });
});

describe('shiftDay', () => {
  it('steps across months and years by the calendar', () => {
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    // The night the clocks change is still one day.
    expect(shiftDay('2026-11-01', 1)).toBe('2026-11-02');
  });
});

import { planDayFor } from '../lib/activity';

describe('planDayFor', () => {
  const assignments = [
    { athlete_id: 'ava', plan_id: 'fall', starts_on: '2026-12-07' },
    { athlete_id: 'ava', plan_id: 'winter', starts_on: '2026-12-21' },
    { athlete_id: 'jack', plan_id: 'base', starts_on: '2026-12-21' },
  ];

  it('finds the plan, week and weekday a run fell on', () => {
    expect(planDayFor(assignments, 'ava', '2026-12-16')).toEqual({ planId: 'fall', week: 2, day: 3 });
    expect(planDayFor(assignments, 'ava', '2026-12-23')).toEqual({ planId: 'winter', week: 1, day: 3 });
    expect(planDayFor(assignments, 'ava', '2026-12-27')).toEqual({ planId: 'winter', week: 1, day: 7 });
  });

  it('finds nothing before a plan starts, or for someone else', () => {
    expect(planDayFor(assignments, 'ava', '2026-12-01')).toBeNull();
    expect(planDayFor(assignments, 'mia', '2026-12-23')).toBeNull();
  });
});

import { headsUp } from '../lib/activity';

describe('headsUp', () => {
  it('flags a 9 or 10 on a day planned easy', () => {
    expect(headsUp(9, 'Easy')).toBe('Effort 9/10 on a day planned easy');
    expect(headsUp(10, 'recovery')).toBe('Effort 10/10 on a day planned recovery');
  });

  it('leaves hard days, lower efforts and unplanned runs alone', () => {
    expect(headsUp(10, 'Hard')).toBeNull();
    expect(headsUp(8, 'Easy')).toBeNull();
    expect(headsUp(9, null)).toBeNull();
    expect(headsUp(null, 'Easy')).toBeNull();
    expect(headsUp(9, 'Race Effort')).toBeNull();
  });
});
