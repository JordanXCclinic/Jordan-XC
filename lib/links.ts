/** Web links the coach shares, kept apart from the screens so they can be tested. */

/**
 * A web address as the coach typed it, made whole, or null if it is not one:
 * "drive.google.com/x" → "https://drive.google.com/x". Only http and https.
 */
export function cleanUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? null : `https://${trimmed}`;
  if (!withScheme || withScheme.length > 2000) return null;
  const host = withScheme.replace(/^https?:\/\//i, '').split(/[/?#]/)[0] ?? '';
  return /^[^.\s]+(\.[^.\s]+)+$/.test(host) ? withScheme : null;
}

/** A name for a link the coach did not title: its site, like "docs.google.com". */
export function linkTitle(url: string): string {
  const host = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0] ?? url;
  return host.replace(/^www\./i, '').slice(0, 120);
}
