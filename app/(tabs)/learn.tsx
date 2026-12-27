import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '../../components/Card';
import { EmptyState, LoadingState, Screen } from '../../components/Screen';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { lessonCountLine, type LessonCounts } from '../../lib/lessonCounts';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { POST_COLUMNS, isCoach, type Post } from '../../lib/types';
import { radius, spacing, type, type Palette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/appearance';
import { useReducedMotion } from '../../lib/a11y';

const ALL = 'All';

export default function Learn() {

  const c = useTheme();
  const calm = useReducedMotion();

  const styles = useThemedStyles(makeStyles);

  const { profile, role } = useAuth();
  const staff = isCoach(role);
  const [posts, setPosts] = useState<Post[]>([]);
  /** For coaches: how many people viewed and finished each session. */
  const [counts, setCounts] = useState<Record<string, LessonCounts>>({});
  const [done, setDone] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState(ALL);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data } = await supabase
      .from('posts')
      .select(POST_COLUMNS)
      .not('published_at', 'is', null)
      .order('published_at', { ascending: false })
      .limit(60);
    setPosts((data as Post[] | null) ?? []);

    if (staff) {
      const { data: rows } = await supabase.rpc('lesson_view_counts');
      const map: Record<string, LessonCounts> = {};
      for (const row of (rows as LessonCounts[] | null) ?? []) map[row.post_id] = row;
      setCounts(map);
      setDone(new Set());
    } else {
      // Your own: a parent can also read their runner's completions.
      const { data: completions } = await supabase
        .from('lesson_completions')
        .select('post_id')
        .eq('profile_id', profile?.id ?? '');
      setDone(
        new Set(((completions as { post_id: string }[] | null) ?? []).map((row) => row.post_id))
      );
    }
    setLoading(false);
  }, [staff, profile?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const found = [...new Set(posts.map((post) => post.category).filter(Boolean))] as string[];
    return [ALL, ...found.sort()];
  }, [posts]);

  const shown = useMemo(
    () => (category === ALL ? posts : posts.filter((post) => post.category === category)),
    [posts, category]
  );

  return (
    <Screen
      title="Learn"
      subtitle={
        staff
          ? posts.length > 0
            ? `${posts.length} ${posts.length === 1 ? 'session' : 'sessions'} · views from runners and parents`
            : 'Training, nutrition, and racing from the coaches'
          : posts.length > 0
            ? `${done.size} of ${posts.length} done`
            : 'Training, nutrition, and racing from the coaches'
      }
      onRefresh={load}
    >
      {categories.length > 2 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
        >
          {categories.map((name) => {
            const selected = name === category;
            return (
              <Pressable
                key={name}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setCategory(name)}
                style={[styles.filter, selected && styles.filterSelected]}
              >
                <Text style={[styles.filterText, selected && styles.filterTextSelected]}>
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {loading ? (
        <LoadingState />
      ) : shown.length === 0 ? (
        <EmptyState
          icon="book-outline"
          message="No sessions published yet. Coaching articles and videos will show up here."
        />
      ) : (
        shown.map((post) => (
          <Card key={post.id} onPress={() => router.push(`/post/${post.id}`)} style={styles.card}>
            {post.hero_image_url ? (
              <Image
                source={{ uri: post.hero_image_url }}
                style={styles.hero}
                contentFit="cover"
                transition={calm ? 0 : 200}
                accessibilityIgnoresInvertColors
              />
            ) : null}
            <View style={styles.cardBody}>
              <View style={styles.metaRow}>
                {post.category ? <Text style={styles.category}>{post.category}</Text> : null}
                {done.has(post.id) ? (
                  <View style={styles.doneTag}>
                    <Ionicons name="checkmark-circle" size={14} color={c.success} />
                    <Text style={styles.doneText}>Done</Text>
                  </View>
                ) : null}
                {post.video_url ? (
                  <View style={styles.videoTag}>
                    <Ionicons name="play-circle" size={14} color={c.accent} />
                    <Text style={styles.videoText}>Video</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.title}>{post.title}</Text>
              {post.summary ? (
                <Text style={styles.summary} numberOfLines={3}>
                  {post.summary}
                </Text>
              ) : null}
              {post.published_at ? (
                <Text style={styles.date}>{formatDate(post.published_at)}</Text>
              ) : null}
              {staff ? (
                <View style={styles.views}>
                  <Ionicons name="eye-outline" size={15} color={c.primary} />
                  <Text style={styles.viewsText}>{lessonCountLine(counts[post.id])}</Text>
                </View>
              ) : null}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
  filters: { gap: spacing.sm, paddingVertical: spacing.xs },
  filter: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  filterSelected: { backgroundColor: c.primarySurface, borderColor: c.primary },
  filterText: { ...type.label, color: c.textMuted },
  filterTextSelected: { color: c.textInverse },
  card: { padding: 0, overflow: 'hidden' },
  hero: { width: '100%', height: 168, backgroundColor: c.surfaceSunken },
  cardBody: { padding: spacing.lg, gap: spacing.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  category: { ...type.overline, color: c.primary },
  doneTag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  doneText: { ...type.overline, color: c.success },
  videoTag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  videoText: { ...type.overline, color: c.accent },
  title: { ...type.heading, color: c.text },
  summary: { ...type.body, color: c.textMuted },
  date: { ...type.caption, color: c.textFaint, marginTop: spacing.xs },
  views: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  viewsText: { ...type.label, color: c.primary },
});
