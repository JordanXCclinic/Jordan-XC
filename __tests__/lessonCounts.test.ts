import { lessonCountLine } from '../lib/lessonCounts';

describe('lessonCountLine', () => {
  it('says how many people viewed and finished a session', () => {
    expect(lessonCountLine({ viewers: 12, runners: 9, parents: 3, done: 5 })).toBe(
      '12 people viewed (9 runners, 3 parents) · 5 done'
    );
    expect(lessonCountLine({ viewers: 4, runners: 4, parents: 0, done: 0 })).toBe('4 people viewed · 0 done');
    expect(lessonCountLine({ viewers: 1, runners: 1, parents: 0, done: 1 })).toBe('1 person viewed · 1 done');
  });

  it('says so when nobody has looked yet', () => {
    expect(lessonCountLine(undefined)).toBe('No views yet');
    expect(lessonCountLine({ viewers: 0, runners: 0, parents: 0, done: 0 })).toBe('No views yet');
  });
});
