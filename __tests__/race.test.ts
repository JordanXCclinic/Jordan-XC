import { formatRaceTime, heatAndHip, parseRaceTime, raceResults, runnerRaces, upcomingRaces } from '../lib/race';

describe('parseRaceTime', () => {
  it('reads times the way runners type them, to the hundredth', () => {
    expect(parseRaceTime('58.3')).toBe(58.3);
    expect(parseRaceTime(' 4:58.32 ')).toBe(298.32);
    expect(parseRaceTime('10:45')).toBe(645);
    expect(parseRaceTime('1:02:03.4')).toBe(3723.4);
    expect(parseRaceTime('62')).toBe(62);
  });

  it('refuses what is not a time', () => {
    for (const text of ['', 'abc', '4:75', '4:58.321', '-5', '0', '4::58', '1:2:3:4']) {
      expect(parseRaceTime(text)).toBeNull();
    }
  });
});

describe('formatRaceTime', () => {
  it('shows a time as a results sheet does', () => {
    expect(formatRaceTime(58.3)).toBe('58.30');
    expect(formatRaceTime('298.32')).toBe('4:58.32');
    expect(formatRaceTime(645)).toBe('10:45');
    expect(formatRaceTime(3723.4)).toBe('1:02:03.40');
    expect(formatRaceTime(null)).toBeNull();
  });

  it('reads back what parseRaceTime reads', () => {
    for (const text of ['58.30', '4:58.32', '10:45', '17:02.09']) {
      expect(formatRaceTime(parseRaceTime(text))).toBe(text);
    }
  });
});

describe('heatAndHip', () => {
  it('shows whichever is set', () => {
    expect(heatAndHip({ event: '1600m', heat: '2', hip: '7' })).toBe('Heat 2 · Hip 7');
    expect(heatAndHip({ event: '800m', heat: null, hip: '7' })).toBe('Hip 7');
    expect(heatAndHip({ event: 'Mile', heat: null, hip: null })).toBe('');
  });
});

describe('raceResults', () => {
  it('pairs each event with its time and skips events not run', () => {
    const events = [
      { event: '1600m', heat: '2', hip: '7' },
      { event: '800m', heat: null, hip: '7' },
      { event: '4x400', heat: null, hip: null },
    ];
    expect(raceResults(events, [298.32, null, '61.5'])).toEqual([
      { event: '1600m', time: '4:58.32' },
      { event: '4x400', time: '1:01.50' },
    ]);
    expect(raceResults(events.slice(0, 1), [298.32, 130])).toEqual([
      { event: '1600m', time: '4:58.32' },
      { event: 'Event 2', time: '2:10' },
    ]);
    expect(raceResults(events, null)).toEqual([]);
  });
});

describe('upcomingRaces', () => {
  const opener = [{ event: '1600m', heat: '2', hip: '7' }];
  const workouts = [
    // Saturday of week 4 of a plan starting Mon Nov 9: Dec 5.
    { plan_id: 'p1', week_number: 4, day_of_week: 6, title: 'Opener', meet: 'Birmingham Indoor Opener', race_events: opener },
    // Week 1's Saturday, Nov 14: already run.
    { plan_id: 'p1', week_number: 1, day_of_week: 6, title: 'Time trial', meet: 'Time trial', race_events: opener },
    { plan_id: 'p2', week_number: 2, day_of_week: 6, title: 'x', meet: 'birmingham indoor opener ', race_events: [{ event: '800m', heat: null, hip: '12' }] },
    { plan_id: 'p2', week_number: 3, day_of_week: 3, title: 'Vulcan', meet: 'Vulcan Invitational', race_events: null },
  ];
  const assignments = [
    { plan_id: 'p1', athlete_id: 'henry', starts_on: '2026-11-09' },
    // On p2 from Nov 23, so its week 2 Saturday is Dec 5 too.
    { plan_id: 'p2', athlete_id: 'ava', starts_on: '2026-11-23' },
    { plan_id: 'p2', athlete_id: 'nostart', starts_on: null },
  ];
  const names = { henry: 'Henry Price', ava: 'Ava Brooks' };

  it('lists races still to come by date, then meet, then runner', () => {
    const days = upcomingRaces(workouts, assignments, names, new Date(2026, 11, 3, 15));
    expect(days.map((day) => day.key)).toEqual(['2026-12-05', '2026-12-09']);
    expect(days[0]!.meets).toHaveLength(1);
    expect(days[0]!.meets[0]!.meet).toBe('Birmingham Indoor Opener');
    expect(days[0]!.meets[0]!.runners.map((runner) => [runner.name, runner.events[0]!.event, runner.week])).toEqual([
      ['Ava Brooks', '800m', 2],
      ['Henry Price', '1600m', 4],
    ]);
    expect(days[1]!.meets[0]).toMatchObject({ meet: 'Vulcan Invitational', runners: [{ name: 'Ava Brooks', events: [] }] });
  });

  it('keeps a race on its own day, then drops it', () => {
    expect(upcomingRaces(workouts, assignments, names, new Date(2026, 11, 5, 21))[0]!.key).toBe('2026-12-05');
    expect(upcomingRaces(workouts, assignments, names, new Date(2026, 11, 6, 8))[0]!.key).toBe('2026-12-09');
  });
});

describe('runnerRaces', () => {
  it('puts each race on its runner’s own date, past and to come, soonest first', () => {
    const workouts = [
      { id: 'w2', plan_id: 'p1', week_number: 2, day_of_week: 6, title: 'x', meet: 'Vulcan Invitational', race_events: null },
      { id: 'w1', plan_id: 'p1', week_number: 1, day_of_week: 6, title: 'Time trial', meet: null, race_events: [{ event: 'Mile', heat: null, hip: '4' }] },
      { id: 'w9', plan_id: 'p9', week_number: 1, day_of_week: 1, title: 'Not theirs', meet: 'Other', race_events: null },
    ];
    const assignments = [
      { plan_id: 'p1', athlete_id: 'ava', starts_on: '2026-11-09' },
      { plan_id: 'p1', athlete_id: 'sam', starts_on: '2026-11-16' },
    ];
    expect(runnerRaces(workouts, assignments).map((race) => [race.athleteId, race.key, race.meet])).toEqual([
      ['ava', '2026-11-14', 'Time trial'],
      ['sam', '2026-11-21', 'Time trial'],
      ['ava', '2026-11-21', 'Vulcan Invitational'],
      ['sam', '2026-11-28', 'Vulcan Invitational'],
    ]);
  });
});
