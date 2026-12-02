import { formatRaceTime, heatAndHip, parseRaceTime, raceResults } from '../lib/race';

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
