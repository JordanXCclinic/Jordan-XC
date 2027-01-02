import {
  describeReminder,
  fitReach,
  reachOptions,
  reminderArgs,
  type CoachReminder,
} from '../lib/reminders';

const base: CoachReminder = {
  id: 'r',
  sent_by: 'c',
  body: 'Bring water',
  audience: 'clinic',
  athlete_ids: null,
  reach: 'both',
  recipients: 12,
  created_at: '2027-06-02T12:00:00Z',
};

describe('coach reminders', () => {
  it('never offers runners only for picked runners, and nothing for coaches', () => {
    expect(reachOptions('clinic').map((o) => o.value)).toEqual(['both', 'parents', 'runners']);
    expect(reachOptions('picked').map((o) => o.value)).toEqual(['both', 'parents']);
    expect(reachOptions('coaches')).toEqual([]);
    expect(fitReach('picked', 'runners')).toBe('both');
    expect(fitReach('clinic', 'parents')).toBe('parents');
  });

  it('sends a group or the picked runners, never both', () => {
    expect(reminderArgs('clinic', ['a'], 'parents')).toEqual({
      p_audience: 'clinic',
      p_athletes: null,
      p_reach: 'parents',
    });
    expect(reminderArgs('picked', ['a', 'b'], 'runners')).toEqual({
      p_audience: null,
      p_athletes: ['a', 'b'],
      p_reach: 'both',
    });
  });

  it('describes who a reminder went to', () => {
    expect(describeReminder(base, {})).toBe('Clinic · Runners and parents · 12 phones');
    expect(describeReminder({ ...base, audience: 'coaches', recipients: 1 }, {})).toBe('Coaches · 1 phone');
    expect(
      describeReminder(
        { ...base, audience: null, athlete_ids: ['a', 'b', 'c', 'd'], reach: 'parents' },
        { a: 'Ari Shaw', b: 'Bo Lane', c: 'Cy Park' }
      )
    ).toBe('Ari Shaw, Bo Lane and 2 more · Parents only · 12 phones');
  });
});
