import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabase';
export { cleanUrl, linkTitle } from './links';

/**
 * Links and PDFs the coach shares with a meeting (0038). Whoever can see the
 * meeting sees them; only staff add or remove them. Files sit in a private
 * bucket and open through a short-lived signed link, like clinic photos.
 */
export type MeetingAttachment = {
  id: string;
  slot_id: string;
  title: string;
  url: string | null;
  storage_path: string | null;
};

export const MEETING_ATTACHMENT_COLUMNS = 'id, slot_id, title, url, storage_path';

export const MEETING_FILES_BUCKET = 'meeting-files';

/** A meeting holds at most this many shared items. */
export const MAX_SHARED = 10;

/** Larger PDFs are refused before upload: 10 MB. */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

const SIGNED_URL_TTL_SECONDS = 10 * 60;

/** Something the coach is about to share, before it is saved. */
export type NewShared =
  | { kind: 'link'; title: string; url: string }
  | { kind: 'pdf'; title: string; file: Blob; size: number };

/** What is shared with each of these meetings, oldest first. */
export async function fetchShared(slotIds: string[]): Promise<Record<string, MeetingAttachment[]>> {
  const out: Record<string, MeetingAttachment[]> = {};
  if (slotIds.length === 0) return out;
  const { data } = await supabase
    .from('meeting_attachments')
    .select(MEETING_ATTACHMENT_COLUMNS)
    .in('slot_id', slotIds)
    .order('created_at', { ascending: true });
  for (const row of (data as MeetingAttachment[] | null) ?? []) (out[row.slot_id] ??= []).push(row);
  return out;
}

/** Opens a shared link, or a fresh signed link to a shared PDF. */
export async function openShared(item: MeetingAttachment): Promise<string | null> {
  let target = item.url;
  if (!target && item.storage_path) {
    const { data, error } = await supabase.storage
      .from(MEETING_FILES_BUCKET)
      .createSignedUrl(item.storage_path, SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) return 'That PDF could not be opened. Try again in a moment.';
    target = data.signedUrl;
  }
  if (!target) return null;
  try {
    await WebBrowser.openBrowserAsync(target);
    return null;
  } catch {
    return 'That could not be opened.';
  }
}

/** Shares one item with a saved meeting: uploads a PDF first, then the row. */
export async function addShared(slotId: string, item: NewShared, by: string): Promise<string | null> {
  if (item.kind === 'link') {
    const { error } = await supabase
      .from('meeting_attachments')
      .insert({ slot_id: slotId, title: item.title, url: item.url, created_by: by });
    return error ? error.message : null;
  }

  const safe = item.title.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file';
  const path = `${slotId}/${Date.now().toString(36)}-${safe}.pdf`;
  const { error: uploadError } = await supabase.storage
    .from(MEETING_FILES_BUCKET)
    .upload(path, item.file, { contentType: 'application/pdf', upsert: false });
  if (uploadError) return uploadError.message;

  const { error } = await supabase
    .from('meeting_attachments')
    .insert({ slot_id: slotId, title: item.title, storage_path: path, created_by: by });
  if (error) {
    // A file nobody points at is unreadable anyway; tidy it rather than leave it.
    await supabase.storage.from(MEETING_FILES_BUCKET).remove([path]);
    return error.message;
  }
  return null;
}

/** Takes one shared item off a meeting, and its file with it. */
export async function removeShared(item: MeetingAttachment): Promise<string | null> {
  const { error } = await supabase.from('meeting_attachments').delete().eq('id', item.id);
  if (error) return error.message;
  if (item.storage_path) await supabase.storage.from(MEETING_FILES_BUCKET).remove([item.storage_path]);
  return null;
}

/**
 * Whether this device can pick a PDF to upload. The web version can, with the
 * browser's own file picker. The phone apps need a file-picker module that is
 * not in the installed builds yet, so they share PDFs as links until the next
 * App Store and Play Store release adds it.
 */
export const canPickPdf = Platform.OS === 'web';

/** Asks for one PDF through the browser's file picker (web only). */
export function pickPdf(): Promise<{ file: Blob; name: string; size: number } | null> {
  if (!canPickPdf || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,.pdf';
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(file ? { file, name: file.name, size: file.size } : null);
    };
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
