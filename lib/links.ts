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

/** A piece of a message: plain words, or a web address to open. */
export type TextPart = { text: string; url: string | null };

// Endings a bare address can have without "https://" or "www." in front, so
// "jordanxcclinic.com/store" is a link but "e.g." and "7.30" are not.
const ENDINGS = 'com|org|net|edu|gov|us|io|co|app|info|ly';
const LABEL = '[a-z0-9](?:[a-z0-9-]*[a-z0-9])?';
const ADDRESS = new RegExp(
  String.raw`\bhttps?:\/\/[^\s<>]+|\bwww\.[^\s<>]+|\b${LABEL}(?:\.${LABEL})*\.(?:${ENDINGS})\b(?:[/?#][^\s<>]*)?`,
  'gi',
);

/** Drops the full stop or bracket that ends the sentence rather than the link. */
function trimEnd(link: string): string {
  let out = link;
  for (;;) {
    const last = out.slice(-1);
    if (/[.,;:!?'"*]/.test(last)) out = out.slice(0, -1);
    else if (last === ')' && (out.match(/\(/g)?.length ?? 0) < (out.match(/\)/g)?.length ?? 0)) out = out.slice(0, -1);
    else if (last === ']' && !out.includes('[')) out = out.slice(0, -1);
    else return out;
  }
}

/**
 * A message cut into words and web addresses, in order, so the addresses can
 * be tapped: "Sign up at jordanxcclinic.com/store." gives the words, then
 * "jordanxcclinic.com/store" opening https://jordanxcclinic.com/store, then ".".
 * The part of an email address after the @ stays words.
 */
export function splitLinks(message: string): TextPart[] {
  const parts: TextPart[] = [];
  const words = (text: string) => {
    if (!text) return;
    const prev = parts[parts.length - 1];
    if (prev && !prev.url) prev.text += text;
    else parts.push({ text, url: null });
  };

  let at = 0;
  for (const match of message.matchAll(ADDRESS)) {
    const start = match.index ?? 0;
    const found = trimEnd(match[0]);
    const before = message[start - 1];
    const after = message[start + found.length];
    const url = before === '@' || after === '@' ? null : cleanUrl(found);
    if (!url) continue;
    words(message.slice(at, start));
    parts.push({ text: found, url });
    at = start + found.length;
  }
  words(message.slice(at));
  return parts;
}
