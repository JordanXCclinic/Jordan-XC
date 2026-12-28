import { meetingUnderway, nextMeeting, groupByDay, meetingButtonHint, shortMeetingWhen } from '../lib/meetings';

const now = new Date('2026-11-28T18:00:00Z');
const slot = (id: string, startsAt: string, minutes = 30) => ({
  id,
  starts_at: startsAt,
  duration_minutes: minutes,
});

describe('nextMeeting', () => {
  it('picks the soonest meeting that has not finished', () => {
    const later = slot('later', '2026-12-02T00:00:00Z');
    const sooner = slot('sooner', '2026-11-30T00:00:00Z');
    const over = slot('over', '2026-11-28T17:00:00Z');
    expect(nextMeeting([later, over, sooner], now)?.id).toBe('sooner');
  });

  it('keeps one that is under way, and drops it once it ends', () => {
    const underway = slot('now', '2026-11-28T17:45:00Z');
    expect(nextMeeting([underway], now)?.id).toBe('now');
    expect(meetingUnderway(underway, now)).toBe(true);
    expect(nextMeeting([underway], new Date('2026-11-28T18:15:00Z'))).toBeNull();
  });

  it('is nothing with no meetings', () => {
    expect(nextMeeting([], now)).toBeNull();
    expect(meetingUnderway(slot('x', '2026-11-29T00:00:00Z'), now)).toBe(false);
  });
});

describe('meetingButtonHint', () => {
  const now = new Date(2026, 11, 28, 15, 0); // Mon Dec 28, 3:00 PM local
  const at = (d: number, h: number, m = 0) => ({ starts_at: new Date(2026, 11, d, h, m).toISOString(), duration_minutes: 30 });
  const time = (h: number) => new Date(2026, 0, 1, h, 0).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  it('shows the next booked meeting first, even with open times', () => {
    expect(meetingButtonHint(at(29, 19), 3, now)).toBe(`Next: Tomorrow ${time(19)}`);
    expect(meetingButtonHint(at(28, 19), 0, now)).toBe(`Next: Today ${time(19)}`);
  });

  it('names the weekday within the week, and the date after', () => {
    const thu = new Date(2026, 11, 31).toLocaleDateString(undefined, { weekday: 'short' });
    expect(meetingButtonHint(at(31, 16), 0, now)).toBe(`Next: ${thu} ${time(16)}`);
    expect(shortMeetingWhen(at(8 + 31, 16).starts_at, now)).toBe(
      `${new Date(2027, 0, 8).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time(16)}`
    );
  });

  it('says a meeting under way is happening now', () => {
    expect(meetingButtonHint(at(28, 14, 45), 0, now)).toBe('Happening now');
  });

  it('counts open times, and offers to ask when there are none', () => {
    expect(meetingButtonHint(null, 3, now)).toBe('3 open times');
    expect(meetingButtonHint(null, 1, now)).toBe('1 open time');
    expect(meetingButtonHint(null, 0, now)).toBe('Ask for a time');
  });
});

describe('groupByDay', () => {
  it('groups times by the local day, earliest first', () => {
    const slot = (d: number, h: number) => ({ id: `${d}-${h}`, starts_at: new Date(2026, 11, d, h).toISOString() });
    const days = groupByDay([slot(30, 9), slot(29, 19), slot(29, 16), slot(29, 23)]);
    expect(days.map((day) => day.slots.map((s) => s.id))).toEqual([['29-16', '29-19', '29-23'], ['30-9']]);
  });
});
