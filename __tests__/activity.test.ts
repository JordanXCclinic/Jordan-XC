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
