import { cleanUrl, linkTitle } from '../lib/links';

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
