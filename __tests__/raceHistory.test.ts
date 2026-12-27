import { eventKey, raceHistory } from '../lib/race';

const day = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};
const race = (workoutId: string, key: string, meet: string, events: string[], seconds: (number | null)[] | null) => ({
  workoutId,
  key,
  date: day(key),
  meet,
  events: events.map((event) => ({ event, heat: '2', hip: '7' })),
  seconds,
});

describe('eventKey', () => {
  it('treats the same race typed different ways as one event', () => {
    expect(eventKey('1600m')).toBe(eventKey('1600 m'));
    expect(eventKey('1600')).toBe('1600m');
    expect(eventKey('Mile')).toBe(eventKey('1 mile'));
    expect(eventKey('5K')).toBe('5k');
  });
});

describe('raceHistory', () => {
  const races = [
    race('w1', '2026-12-05', 'Opener', ['1600m', '800m'], [341.02, 162.68]),
    race('w2', '2026-12-12', 'Holiday Invite', ['1600', '3200m'], [331.42, 742.2]),
    race('w3', '2026-12-19', 'Indoor #3', ['800m'], null),
    race('w4', '2027-01-09', 'New Year Meet', ['1600m'], null),
  ];
  const { prs, meets } = raceHistory(races, '2026-12-27');

  it('keeps the best time in each event, shortest event first', () => {
    expect(prs.map((pr) => [pr.event, pr.time, pr.meet])).toEqual([
      ['800m', '2:42.68', 'Opener'],
      ['1600m', '5:31.42', 'Holiday Invite'],
      ['3200m', '12:22.20', 'Holiday Invite'],
    ]);
  });

  it('lists meets to come first, then results newest first, marking each PR', () => {
    expect(meets.map((m) => [m.meet, m.upcoming])).toEqual([
      ['New Year Meet', true],
      ['Indoor #3', false],
      ['Holiday Invite', false],
      ['Opener', false],
    ]);
    const opener = meets.find((m) => m.meet === 'Opener')!;
    expect(opener.events.map((e) => [e.event, e.time, e.pr])).toEqual([
      ['1600m', '5:41.02', false],
      ['800m', '2:42.68', true],
    ]);
    expect(meets.find((m) => m.meet === 'Indoor #3')!.events[0]!.time).toBeNull();
    expect(opener.events[0]!.meta).toBe('Heat 2 · Hip 7');
  });
});
