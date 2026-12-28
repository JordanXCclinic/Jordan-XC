import { cleanUrl, linkTitle, splitLinks } from '../lib/links';

describe('cleanUrl', () => {
  it('takes a link as a coach pastes or types it', () => {
    expect(cleanUrl(' https://drive.google.com/file/d/abc/view ')).toBe('https://drive.google.com/file/d/abc/view');
    expect(cleanUrl('drive.google.com/file/d/abc')).toBe('https://drive.google.com/file/d/abc');
    expect(cleanUrl('HTTP://Example.com/x?y=1')).toBe('HTTP://Example.com/x?y=1');
  });

  it('refuses what is not a web address', () => {
    for (const text of ['', 'race plan', 'javascript:alert(1)', 'mailto:coach@example.com', 'localhost', 'https://', 'ftp://x.com']) {
      expect(cleanUrl(text)).toBeNull();
    }
  });
});

describe('linkTitle', () => {
  it('names a link by its site', () => {
    expect(linkTitle('https://www.athletic.net/meet/123')).toBe('athletic.net');
    expect(linkTitle('https://docs.google.com/document/d/x')).toBe('docs.google.com');
  });
});

describe('splitLinks', () => {
  const links = (text: string) => splitLinks(text).filter((p) => p.url).map((p) => [p.text, p.url]);

  it('finds a link however the coach typed it', () => {
    expect(links('Register at https://jordanxcclinic.com/store today')).toEqual([
      ['https://jordanxcclinic.com/store', 'https://jordanxcclinic.com/store'],
    ]);
    expect(links('Forms: www.athletic.net/meet/123')).toEqual([['www.athletic.net/meet/123', 'https://www.athletic.net/meet/123']]);
    expect(links('Sign up at jordanxcclinic.com/store')).toEqual([['jordanxcclinic.com/store', 'https://jordanxcclinic.com/store']]);
    expect(links('See Jordanxcclinic.com')).toEqual([['Jordanxcclinic.com', 'https://Jordanxcclinic.com']]);
  });

  it('keeps the words around it, in order', () => {
    expect(splitLinks('Results: al.milesplit.com/meets/1. Great job!')).toEqual([
      { text: 'Results: ', url: null },
      { text: 'al.milesplit.com/meets/1', url: 'https://al.milesplit.com/meets/1' },
      { text: '. Great job!', url: null },
    ]);
    expect(splitLinks('No links here.')).toEqual([{ text: 'No links here.', url: null }]);
    expect(splitLinks('')).toEqual([]);
  });

  it('leaves the sentence ending out of the link', () => {
    expect(links('(details at https://example.com/a)')).toEqual([['https://example.com/a', 'https://example.com/a']]);
    expect(links('https://en.wikipedia.org/wiki/Fartlek_(training), then run')).toEqual([
      ['https://en.wikipedia.org/wiki/Fartlek_(training)', 'https://en.wikipedia.org/wiki/Fartlek_(training)'],
    ]);
    expect(links('Go to https://example.com/x?y=1!')).toEqual([['https://example.com/x?y=1', 'https://example.com/x?y=1']]);
  });

  it('finds every link in a longer message', () => {
    expect(links('Map: https://maps.app.goo.gl/abc\nSchedule: docs.google.com/d/1')).toEqual([
      ['https://maps.app.goo.gl/abc', 'https://maps.app.goo.gl/abc'],
      ['docs.google.com/d/1', 'https://docs.google.com/d/1'],
    ]);
  });

  it('does not turn ordinary words, times or emails into links', () => {
    for (const text of ['e.g. bring water', 'Start at 7.30am', 'Email coach@jordanxcclinic.com', 'a 5.2 mile run', 'the U.S. team', 'javascript:alert(1)', 'example.community']) {
      expect(links(text)).toEqual([]);
    }
  });
});
