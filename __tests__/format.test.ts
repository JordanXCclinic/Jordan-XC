import {
  expandSets,
  isRepSets,
  repFieldLabel,
  repGroups,
  formatDuration,
  formatMileRange,
  formatMiles,
  formatPace,
  formatShortDate,
  formatSplits,
  splitsLabel,
  parseLadder,
  parseDuration,
  parseLocalDateTime,
  planDayLabel,
  roleLabel,
} from '../lib/format';
import {
  currentWeekNumber,
  planDayToday,
  planPositionToday,
  workoutDate,
} from '../lib/training';

describe('parseDuration', () => {
  it('reads a time the way a runner writes it', () => {
    expect(parseDuration('18:23')).toBe(1103);
    expect(parseDuration('1:02:33')).toBe(3753);
    expect(parseDuration('45')).toBe(45);
  });

  it('refuses nonsense rather than storing a wrong time', () => {
    // 18:99 is the typo that matters: it looks like a time and is not one.
    expect(parseDuration('18:99')).toBeNull();
    expect(parseDuration('abc')).toBeNull();
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('1:2:3:4')).toBeNull();
  });

  it('round-trips through the formatter', () => {
    expect(formatDuration(parseDuration('18:23')!)).toBe('18:23');
    expect(formatDuration(parseDuration('1:02:33')!)).toBe('1:02:33');
  });
});

describe('parseLocalDateTime', () => {
  it('builds the date in the device zone, not UTC', () => {
    // `new Date('2026-06-01')` is parsed as UTC and can land on the previous
    // evening, which would move a practice by hours.
    const parsed = parseLocalDateTime('2026-06-01', '07:00')!;
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(5);
    expect(parsed.getDate()).toBe(1);
    expect(parsed.getHours()).toBe(7);
  });

  it('rejects input it cannot trust', () => {
    expect(parseLocalDateTime('June 1', '07:00')).toBeNull();
    expect(parseLocalDateTime('2026-06-01', '7pm')).toBeNull();
  });
});

describe('training plan weeks', () => {
  it('counts weeks from the Monday of the starting week', () => {
    // A plan starting Wednesday still has that whole week as week 1.
    expect(currentWeekNumber('2026-06-03', new Date(2026, 5, 5))).toBe(1);
    expect(currentWeekNumber('2026-06-03', new Date(2026, 5, 8))).toBe(2);
    expect(currentWeekNumber('2026-06-03', new Date(2026, 5, 15))).toBe(3);
  });

  it('shows week 1 to someone who opens the app early', () => {
    expect(currentWeekNumber('2026-06-03', new Date(2026, 4, 20))).toBe(1);
  });

  it('numbers days Monday first, the way a plan is written', () => {
    expect(planDayToday(new Date(2026, 5, 1))).toBe(1);
    expect(planDayToday(new Date(2026, 5, 7))).toBe(7);
    expect(planDayLabel(1)).toBe('Mon');
    expect(planDayLabel(7)).toBe('Sun');
  });

  it('puts each workout on its calendar date', () => {
    // Starts Monday 7 June 2027: week 1 Monday is that day, week 2 Wednesday
    // is nine days later.
    expect(workoutDate('2027-06-07', 1, 1)).toEqual(new Date(2027, 5, 7));
    expect(workoutDate('2027-06-07', 2, 3)).toEqual(new Date(2027, 5, 16));
    // Starting midweek, week 1 still runs from that week's Monday.
    expect(workoutDate('2026-06-03', 1, 1)).toEqual(new Date(2026, 5, 1));
  });

  it('has no "today" before the plan starts', () => {
    // The bug this replaced: a June plan showed a week-one workout as today's
    // every day of the autumn before it.
    expect(planPositionToday('2027-06-07', new Date(2026, 8, 29))).toBeNull();
    expect(planPositionToday('2027-06-07', new Date(2027, 5, 7))).toEqual({ week: 1, day: 1 });
    expect(planPositionToday('2027-06-07', new Date(2027, 5, 16))).toEqual({ week: 2, day: 3 });
  });

  it('keeps counting weeks correctly across a clock change', () => {
    // The week of 8 March 2027 is an hour short where clocks spring forward.
    // Dividing elapsed time by exactly seven days called the next Monday the
    // week before. Only visible in a zone with the change, but never wrong.
    expect(currentWeekNumber('2027-03-08', new Date(2027, 2, 15))).toBe(2);
    expect(currentWeekNumber('2027-03-08', new Date(2027, 2, 14))).toBe(1);
  });
});

describe('formatShortDate', () => {
  it('reads as a month and day', () => {
    expect(formatShortDate(new Date(2027, 5, 7))).toMatch(/Jun\s*7|7\s*Jun/);
  });
});

describe('labels', () => {
  it('says one-on-one rather than private_client', () => {
    expect(roleLabel('private_client')).toBe('One-on-one');
    expect(roleLabel('admin')).toBe('Admin');
  });

  it('does not print a trailing zero on whole miles', () => {
    expect(formatMiles(6)).toBe('6 mi');
    expect(formatMiles(6.2)).toBe('6.2 mi');
    expect(formatMiles(null)).toBeNull();
  });
});

describe('formatMileRange', () => {
  it('reads as a single distance when there is no range', () => {
    expect(formatMileRange(6, null)).toBe('6 mi');
    expect(formatMileRange(6.2, null)).toBe('6.2 mi');
    expect(formatMileRange(null, null)).toBeNull();
  });

  it('joins the two ends with an en dash, not a hyphen', () => {
    // A hyphen next to times like 42:30 reads as a minus sign.
    expect(formatMileRange(4, 6)).toBe('4\u20136 mi');
    expect(formatMileRange(4.5, 6.25)).toBe('4.5\u20136.25 mi');
  });

  it('ignores a far end that is not actually further', () => {
    // Stored rows should never look like this, but a range of nothing is
    // worse to show than the single distance it really is.
    expect(formatMileRange(6, 6)).toBe('6 mi');
    expect(formatMileRange(6, 4)).toBe('6 mi');
  });

  it('shows nothing when only the far end is set', () => {
    // Half a range is not a distance, so it is not rendered as one.
    expect(formatMileRange(null, 6)).toBeNull();
  });
});

describe('formatPace', () => {
  it('divides time by distance into minutes per mile', () => {
    expect(formatPace(5, 37 * 60 + 40)).toBe('7:32 /mi');
    expect(formatPace(3.1, 18 * 60 + 23)).toBe('5:56 /mi');
    expect(formatPace('6.20', 2700)).toBe('7:15 /mi');
  });

  it('says nothing without both a distance and a time', () => {
    expect(formatPace(null, 1800)).toBeNull();
    expect(formatPace(4, null)).toBeNull();
    expect(formatPace(0, 1800)).toBeNull();
  });

  it('treats an hour a mile or slower as a typo, not a pace', () => {
    expect(formatPace(0.1, 1800)).toBeNull();
  });
});

describe('formatSplits', () => {
  it('lists rep times in order', () => {
    expect(formatSplits([165, 164, 166])).toBe('2:45 · 2:44 · 2:46');
    expect(formatSplits([])).toBeNull();
    expect(formatSplits(null)).toBeNull();
  });
});

describe('splitsLabel', () => {
  it('names the reps when the coach said what they are', () => {
    expect(splitsLabel({ split_count: 6, split_label: '800m' })).toBe('6 × 800m splits');
    expect(splitsLabel({ split_count: 4, split_label: null })).toBe('4 splits');
  });
});

describe('ladders', () => {
  it('reads a typed ladder as one distance per rep', () => {
    expect(parseLadder('400, 800, 1200, 800, 400')).toEqual(['400', '800', '1200', '800', '400']);
    expect(parseLadder(' 1 mile ,800,, ')).toEqual(['1 mile', '800']);
  });

  it('names a ladder and its splits by distance', () => {
    expect(
      splitsLabel({ split_count: 3, split_label: null, split_labels: ['400', '800', '400'] })
    ).toBe('Ladder: 400 · 800 · 400');
    expect(formatSplits([72, 150, 70], ['400', '800', '400'])).toBe('400 1:12 · 800 2:30 · 400 1:10');
  });
});

describe('sets', () => {
  const session = ['1200', '1200', '1200', '1200', '300', '300', '300'];

  it('spreads sets into a distance for each rep', () => {
    expect(expandSets([{ reps: 4, distance: '1200' }, { reps: 3, distance: '300' }])).toEqual(session);
  });

  it('groups reps back into sets, and tells sets from a ladder', () => {
    expect(repGroups(session)).toEqual([
      { label: '1200', count: 4 },
      { label: '300', count: 3 },
    ]);
    expect(isRepSets(session)).toBe(true);
    expect(isRepSets(['400', '800', '1200', '800', '400'])).toBe(false);
    expect(isRepSets(null)).toBe(false);
  });

  it('names sets the way a coach writes them', () => {
    expect(splitsLabel({ split_count: 7, split_label: null, split_labels: session })).toBe('4 × 1200, 3 × 300');
  });

  it('labels each rep box by its place in the set', () => {
    expect(repFieldLabel(session, 0)).toBe('1200 · 1 of 4');
    expect(repFieldLabel(session, 3)).toBe('1200 · 4 of 4');
    expect(repFieldLabel(session, 4)).toBe('300 · 1 of 3');
    expect(repFieldLabel(['1200', '1200', '1600'], 2)).toBe('1600');
    expect(repFieldLabel(['400', '800', '400'], 1)).toBe('Rep 2 · 800');
    expect(repFieldLabel(null, 2)).toBe('Rep 3');
  });

  it('shows logged splits one set at a time, including a session cut short', () => {
    expect(formatSplits([241, 238, 239, 242, 52, 51, 50], session)).toBe(
      '1200: 4:01, 3:58, 3:59, 4:02 · 300: 0:52, 0:51, 0:50'
    );
    expect(formatSplits([241, 238, 239, 242, 52], session)).toBe('1200: 4:01, 3:58, 3:59, 4:02 · 300: 0:52');
  });
});

import { splitDuration } from '../lib/format';

describe('splitDuration', () => {
  it('splits a total into hours, minutes and seconds for the wheels', () => {
    expect(splitDuration(2730)).toEqual([0, 45, 30]);
    expect(splitDuration(3723)).toEqual([1, 2, 3]);
    expect(splitDuration(null)).toEqual([0, 0, 0]);
    expect(splitDuration(0)).toEqual([0, 0, 0]);
  });
});

import { intensityChoice } from '../lib/format';

describe('intensity buttons', () => {
  it('puts a saved intensity back on its button, whatever its case', () => {
    expect(intensityChoice('Hard')).toEqual({ choice: 'Hard', other: '' });
    expect(intensityChoice(' race effort ')).toEqual({ choice: 'Race Effort', other: '' });
  });

  it('keeps a word of the coach’s own under Other', () => {
    expect(intensityChoice('Tempo')).toEqual({ choice: 'Other', other: 'Tempo' });
  });

  it('leaves no button lit when there is no intensity', () => {
    expect(intensityChoice(null)).toEqual({ choice: null, other: '' });
    expect(intensityChoice('  ')).toEqual({ choice: null, other: '' });
  });
});
