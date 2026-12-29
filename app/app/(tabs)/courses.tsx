import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import type { CourseSummary } from '@review-agent/shared';
import { Card, Chip, EmptyState, ErrorBanner, Skeleton } from '@/components';
import { useCourses } from '@/hooks';
import { daysUntilExam, formatCountdown, formatExamDate, useI18n } from '@/i18n';
import { CourseEditor } from '@/screens/CourseEditor';
import { getErrorMessage } from '@/screens/errorMessages';
import { colors, layout, shadows } from '@/theme';

function CourseRow({ course, onEdit }: { course: CourseSummary; onEdit: () => void }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const days = daysUntilExam(course.examDate);
  const countdown = formatCountdown(days, locale);
  const credits = t('courses.creditsValue', { credits: course.credits });
  const date = formatExamDate(course.examDate, locale);
  return (
    <Card style={styles.card} padding={0}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('courses.cardA11y', { name: course.name, date, countdown, credits })}
        style={({ pressed }) => [styles.content, pressed && { opacity: 0.7 }]}
        onPress={() => router.push({ pathname: '/course/[id]', params: { id: course.id } })}
      >
        <View style={[styles.stripe, { backgroundColor: course.color }]} />
        <View style={styles.details}>
          <Text numberOfLines={2} style={styles.courseName}>
            {course.name}
          </Text>
          <Text style={styles.date}>{date}</Text>
          <View style={styles.meta}>
            <Chip
              label={countdown}
              tone={days < 0 ? 'neutral' : days <= 3 ? 'warning' : days <= 7 ? 'info' : 'success'}
            />
            <Text style={styles.stat}>{credits}</Text>
            <Text style={styles.stat}>
              {t('courseDetail.topicsCount', { count: course.topicCount })}
            </Text>
          </View>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('courses.manageCourseA11y', { name: course.name })}
        onPress={onEdit}
        style={styles.more}
      >
        <Ionicons name="ellipsis-horizontal" size={23} color={colors.textSecondary} />
      </Pressable>
    </Card>
  );
}

export default function CoursesScreen() {
  const { t } = useI18n();
  const { data, isPending, error, refetch, isRefetching } = useCourses();
  const [editing, setEditing] = useState<CourseSummary | null | undefined>();
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) void refetch();
      focusedBefore.current = true;
    }, [refetch]),
  );
  const courses = data ?? [];
  const upcoming = courses.filter((c) => daysUntilExam(c.examDate) >= 0);
  const past = courses.filter((c) => daysUntilExam(c.examDate) < 0);
  const renderRow = (course: CourseSummary) => (
    <CourseRow key={course.id} course={course} onEdit={() => setEditing(course)} />
  );
  return (
    <SafeAreaView edges={['left', 'right', 'top']} style={styles.screen}>
      <View style={styles.column}>
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
          }
        >
          <View style={styles.header}>
            <Text style={styles.kicker}>{t('courses.eyebrow')}</Text>
            <Text accessibilityRole="header" style={styles.title}>
              {t('courses.title')}
            </Text>
            <Text style={styles.subtitle}>{t('courses.subtitle')}</Text>
          </View>
          {isPending && [1, 2, 3].map((i) => <Skeleton key={i} height={130} radius={16} />)}
          {error && (
            <ErrorBanner
              title={t('courses.loadErrorTitle')}
              message={getErrorMessage(error, t)}
              onRetry={() => void refetch()}
            />
          )}
          {!isPending && !error && courses.length === 0 && (
            <EmptyState
              title={t('courses.emptyTitle')}
              description={t('courses.emptyDescription')}
              icon={<Ionicons name="library-outline" size={36} color={colors.primary} />}
              actionLabel={t('courses.newCourse')}
              onAction={() => setEditing(null)}
              style={styles.empty}
            />
          )}
          {upcoming.map(renderRow)}
          {past.length > 0 && <Text style={styles.past}>{t('courses.done')}</Text>}
          {past.map(renderRow)}
        </ScrollView>
        {courses.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('courses.newCourse')}
            style={({ pressed }) => [
              styles.fab,
              pressed && { backgroundColor: colors.primaryPressed },
            ]}
            onPress={() => setEditing(null)}
          >
            <Ionicons name="add" color={colors.onPrimary} size={30} />
          </Pressable>
        )}
      </View>
      {editing !== undefined && (
        <CourseEditor course={editing} onClose={() => setEditing(undefined)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: layout.maxContentWidth },
  list: { padding: layout.screenPadding, paddingTop: 32, paddingBottom: 110, gap: 14, flexGrow: 1 },
  header: { gap: 7, marginBottom: 14 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1.4, color: colors.accent },
  title: { fontSize: 32, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  card: { borderWidth: 1, borderColor: colors.divider },
  content: { flexDirection: 'row', gap: 14, padding: 18 },
  stripe: { width: 5, borderRadius: 4 },
  details: { gap: 7, flex: 1 },
  courseName: {
    paddingRight: 32,
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 26,
    color: colors.text,
  },
  date: { fontSize: 15, color: colors.textSecondary },
  meta: { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  stat: { fontSize: 13, color: colors.textSecondary },
  more: {
    position: 'absolute',
    right: 5,
    top: 8,
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  past: { fontSize: 17, fontWeight: '600', color: colors.textMuted, marginTop: 16 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 22,
    borderRadius: 28,
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    ...shadows.md,
  },
  empty: { marginTop: 38 },
});
