import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { TextField } from './Field';
import {
  MAX_PDF_BYTES,
  MAX_SHARED,
  canPickPdf,
  cleanUrl,
  linkTitle,
  openShared,
  pickPdf,
  type MeetingAttachment,
  type NewShared,
} from '../lib/meetingFiles';
import { radius, spacing, type, type Palette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/appearance';

/** "PDF", or the link's site. */
function detailOf(item: { url: string | null; storage_path: string | null }): string {
  return item.storage_path ? 'PDF' : item.url ? linkTitle(item.url) : '';
}

/**
 * What the coach shared with a meeting, as rows to tap: a link opens in the
 * browser, a PDF opens through a fresh signed link. Shown to the family and
 * on the coach's own list.
 */
export function SharedList({ items }: { items: MeetingAttachment[] }) {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) return null;

  return (
    <View style={styles.list}>
      <Text style={styles.listHead}>Shared by Coach</Text>
      {items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="link"
          accessibilityLabel={`Open ${item.title}, ${detailOf(item)}`}
          onPress={async () => {
            setError(null);
            setError(await openShared(item));
          }}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.rowIcon}>
            <Ionicons name={item.storage_path ? 'document-text' : 'link'} size={18} color={c.primary} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.rowDetail} numberOfLines={1}>
              {detailOf(item)}
            </Text>
          </View>
          <Ionicons name="open-outline" size={18} color={c.textFaint} />
        </Pressable>
      ))}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

/** One row in the editor: saved already, or waiting for the meeting to be saved. */
export type EditorItem = { key: string; title: string; kind: 'link' | 'pdf'; detail: string };

/**
 * Where the coach adds links and PDFs to a meeting, as many as needed. It
 * hands each one to onAdd and each removal to onRemove; the caller decides
 * whether that saves at once (a meeting on the list) or with the form.
 */
export function SharedEditor({
  items,
  onAdd,
  onRemove,
}: {
  items: EditorItem[];
  onAdd: (item: NewShared) => Promise<string | null>;
  onRemove: (key: string) => Promise<string | null>;
}) {
  const c = useTheme();
  const styles = useThemedStyles(makeStyles);

  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const full = items.length >= MAX_SHARED;

  async function addLink() {
    const clean = cleanUrl(url);
    if (!clean) {
      setError('That is not a web address. Paste the whole link, like https://drive.google.com/…');
      return;
    }
    setBusy(true);
    setError(null);
    const problem = await onAdd({ kind: 'link', url: clean, title: title.trim().slice(0, 120) || linkTitle(clean) });
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    setUrl('');
    setTitle('');
    setAdding(false);
  }

  async function addPdf() {
    setError(null);
    const picked = await pickPdf();
    if (!picked) return;
    if (picked.size > MAX_PDF_BYTES) {
      setError('That PDF is over 10 MB. Share a link to it instead.');
      return;
    }
    if (!/\.pdf$/i.test(picked.name)) {
      setError('Only PDFs can be uploaded. For anything else, share a link.');
      return;
    }
    setBusy(true);
    const problem = await onAdd({
      kind: 'pdf',
      file: picked.file,
      size: picked.size,
      title: picked.name.replace(/\.pdf$/i, '').slice(0, 120) || 'PDF',
    });
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <View style={styles.editor}>
      <Text style={styles.editorLabel}>Links and PDFs to share</Text>
      <Text style={styles.editorHint}>
        They see these with the meeting and can open them. Add as many as you need.
      </Text>

      {items.map((item) => (
        <View key={item.key} style={styles.row}>
          <View style={styles.rowIcon}>
            <Ionicons name={item.kind === 'pdf' ? 'document-text' : 'link'} size={18} color={c.primary} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.rowDetail} numberOfLines={1}>
              {item.detail}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${item.title}`}
            hitSlop={8}
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              setError(await onRemove(item.key));
              setBusy(false);
            }}
          >
            <Ionicons name="close-circle" size={22} color={c.textFaint} />
          </Pressable>
        </View>
      ))}

      {adding ? (
        <View style={styles.addBox}>
          <TextField
            label="Link"
            value={url}
            onChangeText={setUrl}
            placeholder="https://drive.google.com/…"
            keyboardType="url"
            autoCapitalize="none"
            textContentType="URL"
            maxLength={2000}
          />
          <TextField
            label="What it is"
            value={title}
            onChangeText={setTitle}
            placeholder="Meet information"
            hint="Optional. Without one, the link shows the website’s name."
            maxLength={120}
          />
          <View style={styles.addActions}>
            <Button
              label="Cancel"
              variant="secondary"
              onPress={() => {
                setAdding(false);
                setUrl('');
                setTitle('');
                setError(null);
              }}
              style={styles.addAction}
            />
            <Button label="Add link" loading={busy} onPress={addLink} style={styles.addAction} />
          </View>
        </View>
      ) : !full ? (
        <View style={styles.addActions}>
          <Button
            label="Add a link"
            icon="link"
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setAdding(true);
              setError(null);
            }}
            style={styles.addAction}
          />
          {canPickPdf ? (
            <Button
              label="Add a PDF"
              icon="document-text-outline"
              variant="secondary"
              loading={busy}
              onPress={addPdf}
              style={styles.addAction}
            />
          ) : null}
        </View>
      ) : (
        <Text style={styles.editorHint}>That is the most one meeting can hold ({MAX_SHARED}).</Text>
      )}

      {!canPickPdf && !adding && !full ? (
        <Text style={styles.editorHint}>
          For a PDF, share a link to it (Google Drive, Dropbox). Uploading a PDF from the phone comes with the next
          App Store update; the web version can upload one now.
        </Text>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    list: { gap: spacing.sm, marginTop: spacing.md },
    listHead: { ...type.overline, color: c.textFaint },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: spacing.md,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    pressed: { opacity: 0.7 },
    rowIcon: {
      width: 34,
      height: 34,
      borderRadius: radius.sm,
      backgroundColor: c.primaryTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowText: { flex: 1, minWidth: 0 },
    rowTitle: { ...type.bodyStrong, color: c.text },
    rowDetail: { ...type.caption, color: c.textMuted },
    error: { ...type.caption, color: c.danger },
    editor: { gap: spacing.sm },
    editorLabel: { ...type.label, color: c.text },
    editorHint: { ...type.caption, color: c.textMuted },
    addBox: { gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
    addActions: { flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' },
    addAction: { flexGrow: 1 },
  });
