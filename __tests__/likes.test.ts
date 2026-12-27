import { coachLabel, likedLine } from '../lib/likes';

describe('likes', () => {
  it('names the coach by first name', () => {
    expect(coachLabel('Will Jordan')).toBe('Coach Will');
    expect(coachLabel('')).toBe('A coach');
    expect(coachLabel(null)).toBe('A coach');
  });

  it('says who liked a run', () => {
    expect(likedLine([])).toBeNull();
    expect(likedLine(null)).toBeNull();
    expect(likedLine([{ coach_name: 'Will Jordan' }])).toBe('Coach Will liked this');
    expect(likedLine([{ coach_name: 'Will Jordan' }, { coach_name: 'Bela Doss' }])).toBe(
      'Coach Will and Coach Bela liked this'
    );
    expect(
      likedLine([{ coach_name: 'Will Jordan' }, { coach_name: 'Bela Doss' }, { coach_name: 'Brody Lane' }])
    ).toBe('Coach Will and 2 others liked this');
  });
});
