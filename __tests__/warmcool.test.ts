import { summarizeDay } from '../lib/activity';
import { milesByDay, pacedParts, runMiles, warmCoolLines } from '../lib/mileage';

const workoutDay = {
  distance_miles: '3',
  duration_seconds: 1110,
  warmup_miles: '2',
  warmup_seconds: 1020,
  cooldown_miles: 1.5,
  cooldown_seconds: 780,
};

describe('warm-up and cool-down', () => {
  it('count toward the day’s miles', () => {
    expect(runMiles(workoutDay)).toBe(6.5);
    expect(runMiles({ distance_miles: 5 })).toBe(5);
    expect(runMiles({ distance_miles: null, warmup_miles: '1.25' })).toBe(1.25);
  });

  it('show as their own lines, each with its pace', () => {
    expect(warmCoolLines(workoutDay)).toEqual(['Warm-up 2 mi · 17:00 · 8:30 /mi', 'Cool-down 1.5 mi · 13:00 · 8:40 /mi']);
    expect(warmCoolLines({ distance_miles: 5 })).toEqual([]);
    expect(warmCoolLines({ distance_miles: 3, warmup_miles: 2 })).toEqual(['Warm-up 2 mi']);
  });

  it('pace only the parts that have both miles and a time', () => {
    expect(pacedParts(workoutDay)).toEqual({ seconds: 2910, miles: 6.5 });
    expect(pacedParts({ distance_miles: 3, duration_seconds: 1110, warmup_miles: 2 })).toEqual({ seconds: 1110, miles: 3 });
  });

  it('fill the week’s bars and the coach’s day total', () => {
    const monday = new Date(2026, 11, 7);
    const bars = milesByDay([{ logged_on: '2026-12-08', ...workoutDay }, { logged_on: '2026-12-08', distance_miles: 1 }], monday);
    expect(bars[1]).toBe(7.5);
    expect(summarizeDay([{ athlete_id: 'a', ...workoutDay }, { athlete_id: 'b', distance_miles: 4 }]).miles).toBe(10.5);
  });
});
