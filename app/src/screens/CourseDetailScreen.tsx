import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type DimensionValue } from 'react-native';
import type {
  CourseDetailData,
  JobStatusData,
  MaterialStatus,
  TopicItem,
} from '../../../shared/contracts';
import { getContentClient, type ContentClient } from '../api/contentClient';
import { Button, Card, Chip, EmptyState, ErrorBanner, Skeleton } from '../components';
import { useI18n } from '../i18n';
import { daysUntilExam, formatCountdown, formatExamDate, formatPercent } from '../i18n/format';
import { colors, courseColors, layout, radii, spacing, typography, type ChipTone } from '../theme';
import { getErrorMessage } from './errorMessages';

const STATUS_TONES: Record<MaterialStatus, ChipTone> = {
  PENDING: 'neutral',
  PROCESSING: 'info',
  READY: 'success',
  FAILED: 'danger',
};

export interface CourseDetailScreenProps {
  courseId: string;
  focused?: boolean;
  client?: ContentClient;
  onBack?: () => void;
  onOpenUpload?: () => void;
  onOpenManualTopics?: () => void;
  onOpenTopic?: (topicId: string) => void;
  onOpenPlan?: () => void;
  onGeneratePlan?: () => Promise<void>;
}

/**
 * Screen 3 — Course details (Sprint 1.6 skeleton + Sprint 2.4 real materials/topics data).
 * Shows the course header, uploaded materials with live job progress, the topic outline,
 * and the optional plan action once the caller enables it.
 */
export function CourseDetailScreen({
  courseId,
  focused = true,
  client,
  onBack,
  onOpenUpload,
  onOpenManualTopics,
  onOpenTopic,
  onOpenPlan,
  onGeneratePlan,
}: CourseDetailScreenProps) {
  const { locale, t } = useI18n();
  const api = client ?? getContentClient();

  const [course, setCourse] = useState<CourseDetailData | null>(null);
  const materials = course?.materials ?? [];
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [jobs, setJobs] = useState<Record<string, JobStatusData>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const loadSequence = useRef(0);

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      const sequence = ++loadSequence.current;
      if (!options?.silent) {
        setLoading(true);
      }
      try {
        const courseData = await api.getCourse(courseId);
        if (sequence !== loadSequence.current) return;
        // Only the topics endpoint supplies demo placeholders before the first upload.
        const topicList = courseData.topics.length
          ? courseData.topics
          : await api.listTopics(courseId);
        if (sequence !== loadSequence.current) return;
        setCourse(courseData);
        setTopics(topicList);
        setLoadError(null);
      } catch (error) {
        if (sequence === loadSequence.current) setLoadError(getErrorMessage(error, t));
      } finally {
        if (sequence === loadSequence.current) setLoading(false);
      }
    },
    [api, courseId, t],
  );

  useEffect(() => {
    if (!focused) return;
    void load();
    return () => {
      // A response from before the upload must not replace the refreshed outline.
      loadSequence.current++;
    };
  }, [focused, load]);

  const activeJobIdsKey = useMemo(
    () =>
      materials
        .flatMap((material) =>
          (material.status === 'PENDING' || material.status === 'PROCESSING') &&
          material.latestJobId
            ? [material.latestJobId]
            : [],
        )
        .join(','),
    [materials],
  );

  // Poll jobs while any material is queued/processing (2.5 s interval, contract screen 3 spec).
  useEffect(() => {
    if (!focused || !activeJobIdsKey) {
      return;
    }
    const ids = activeJobIdsKey.split(',');
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async (): Promise<void> => {
      try {
        const results = await Promise.all(ids.map((jobId) => api.getJob(jobId)));
        if (cancelled) {
          return;
        }
        const updates: Record<string, JobStatusData> = {};
        for (const job of results) {
          updates[job.id] = job;
        }
        setJobs((previous) => ({ ...previous, ...updates }));

        if (results.some((job) => job.status === 'READY' || job.status === 'FAILED')) {
          // Keep polling until the material list also reflects the terminal job state.
          await load({ silent: true });
        }
      } catch {
        // Transient network error: keep polling quietly.
      }
      if (!cancelled) {
        timer = setTimeout(() => {
          void poll();
        }, 2500);
      }
    };

    timer = setTimeout(() => {
      void poll();
    }, 600);

    return () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [focused, activeJobIdsKey, api, load]);

  const handleRetryMaterial = useCallback(
    async (jobId: string) => {
      setRetryingJobId(jobId);
      setActionError(null);
      try {
        await api.retryJob(jobId);
        await load({ silent: true });
      } catch (error) {
        setActionError(getErrorMessage(error, t));
      } finally {
        setRetryingJobId(null);
      }
    },
    [api, load, t],
  );

  const showPlanAction = Boolean(onGeneratePlan || onOpenPlan);
  const canGenerate = topics.length > 0;

  const handleGeneratePlan = async (): Promise<void> => {
    if (!canGenerate || generatingPlan) {
      return;
    }
    setGeneratingPlan(true);
    setActionError(null);
    try {
      if (onGeneratePlan) {
        await onGeneratePlan();
      } else {
        await api.generatePlan(courseId);
      }
      onOpenPlan?.();
    } catch (error) {
      setActionError(getErrorMessage(error, t));
    } finally {
      setGeneratingPlan(false);
    }
  };

  const coursePalette = useMemo(() => {
    if (!course) {
      return { background: colors.primarySoft, solid: colors.primary };
    }
    const match = Object.values(courseColors).find(
      (palette) => palette.solid.toLowerCase() === course.color.toLowerCase(),
    );
    return match ?? { background: colors.primarySoft, solid: colors.primary };
  }, [course]);

  const daysLeft = course ? daysUntilExam(course.examDate) : 0;
  const countdownTone: ChipTone =
    daysLeft <= 0 ? 'neutral' : daysLeft <= 3 ? 'danger' : daysLeft <= 7 ? 'warning' : 'primary';
  const isParsing = materials.some(
    (material) => material.status === 'PENDING' || material.status === 'PROCESSING',
  );

  const materialStatusLabel = (status: MaterialStatus): string => {
    switch (status) {
      case 'PENDING':
        return t('courseDetail.statusQueued');
      case 'PROCESSING':
        return t('courseDetail.statusProcessing');
      case 'READY':
        return t('courseDetail.statusReady');
      case 'FAILED':
        return t('courseDetail.statusFailed');
      default:
        return t('courseDetail.statusQueued');
    }
  };

  const renderHeader = () => (
    <View style={styles.header}>
      {onBack ? (
        <Button
          label={t('common.back')}
          variant="ghost"
          size="sm"
          onPress={onBack}
          style={styles.backButton}
        />
      ) : null}
      <Text accessibilityRole="header" style={styles.headerTitle}>
        {t('courseDetail.title')}
      </Text>
    </View>
  );

  if (loading && !course) {
    return (
      <View style={styles.container}>
        {renderHeader()}
        <View style={styles.content}>
          <Card style={styles.courseCard}>
            <Skeleton height={24} width="55%" />
            <View style={styles.skeletonRow}>
              <Skeleton height={28} width={96} radius={radii.full} />
              <Skeleton height={28} width={84} radius={radii.full} />
            </View>
          </Card>
          <Skeleton height={20} width="30%" style={styles.skeletonTitle} />
          <Skeleton height={72} radius={radii.md} />
          <Skeleton height={20} width="35%" style={styles.skeletonTitle} />
          <Skeleton height={88} radius={radii.md} />
          <Skeleton height={88} radius={radii.md} style={styles.skeletonGap} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {renderHeader()}
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {loadError ? (
          <ErrorBanner
            title={t('courses.loadErrorTitle')}
            message={loadError}
            onRetry={() => {
              void load();
            }}
            retryLabel={t('common.retry')}
            style={styles.banner}
          />
        ) : null}
        {!showPlanAction && actionError ? (
          <ErrorBanner message={actionError} style={styles.banner} />
        ) : null}

        {course ? (
          <Card style={styles.courseCard}>
            <View style={styles.courseHeader}>
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[styles.courseColorDot, { backgroundColor: coursePalette.solid }]}
              />
              <Text style={styles.courseName}>{course.name}</Text>
            </View>
            <View style={styles.chipsRow}>
              <Chip label={formatExamDate(course.examDate, locale)} tone="neutral" />
              <Chip label={formatCountdown(daysLeft, locale)} tone={countdownTone} />
              <Chip label={t('courses.creditsValue', { credits: course.credits })} tone="neutral" />
            </View>
          </Card>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {t('courseDetail.materials')}
          </Text>
          <Button
            label={t('courseDetail.upload')}
            variant="secondary"
            size="sm"
            onPress={onOpenUpload}
          />
        </View>

        {materials.length === 0 && !loading ? (
          <EmptyState
            title={t('courseDetail.noMaterials')}
            description={t('courseDetail.materialsHint')}
            actionLabel={t('courseDetail.noMaterialsCta')}
            onAction={onOpenUpload}
            style={styles.emptyBlock}
          />
        ) : null}

        {materials.map((material) => {
          const jobId = material.latestJobId ?? null;
          const job = jobId ? jobs[jobId] : undefined;
          const statusLabel = materialStatusLabel(material.status);
          const busy = material.status === 'PENDING' || material.status === 'PROCESSING';
          const failed = material.status === 'FAILED';

          return (
            <Card key={material.id} variant="outlined" style={styles.materialCard}>
              <View style={styles.materialRow}>
                <View style={styles.flexOne}>
                  <Text numberOfLines={2} style={styles.materialName}>
                    {material.fileName}
                  </Text>
                  <Text style={styles.metaText}>
                    {t('courseDetail.materialMeta', {
                      pages: material.pageCount ?? '—',
                      status: statusLabel,
                    })}
                  </Text>
                </View>
                <Chip label={statusLabel} tone={STATUS_TONES[material.status]} />
              </View>

              {busy ? (
                <View style={styles.progressWrap}>
                  <View
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: 100, now: job?.progress ?? 0 }}
                    style={styles.progressTrack}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width:
                            `${Math.min(100, Math.max(0, job?.progress ?? 5))}%` as DimensionValue,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.progressLabel}>
                    {t('upload.percent', { percent: Math.round(job?.progress ?? 0) })}
                  </Text>
                </View>
              ) : null}

              {failed ? (
                <View style={styles.failedWrap}>
                  <Text style={styles.failedText}>{t('courseDetail.parseFailed')}</Text>
                  <View style={styles.failedActions}>
                    {jobId ? (
                      <Button
                        label={t('courseDetail.retry')}
                        variant="secondary"
                        size="sm"
                        loading={retryingJobId === jobId}
                        onPress={() => {
                          void handleRetryMaterial(jobId);
                        }}
                      />
                    ) : null}
                    <Button
                      label={t('courseDetail.manualTopics')}
                      variant="ghost"
                      size="sm"
                      onPress={onOpenManualTopics ?? onOpenUpload}
                    />
                  </View>
                </View>
              ) : null}
            </Card>
          );
        })}

        <View style={styles.sectionHeader}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {t('courseDetail.topics')}
          </Text>
          {topics.length > 0 ? (
            <Chip label={t('courseDetail.topicsCount', { count: topics.length })} tone="primary" />
          ) : null}
        </View>

        {isParsing ? <Text style={styles.parsingText}>{t('courseDetail.parsing')}</Text> : null}

        {topics.length === 0 && !isParsing && !loading ? (
          <EmptyState
            title={t('courseDetail.noTopics')}
            description={t('courseDetail.materialsHint')}
            actionLabel={t('courseDetail.noTopicsCta')}
            onAction={onOpenManualTopics ?? onOpenUpload}
            style={styles.emptyBlock}
          />
        ) : null}

        {topics.map((topic, index) => (
          <Card
            key={topic.id}
            variant="outlined"
            onPress={onOpenTopic ? () => onOpenTopic(topic.id) : undefined}
            accessibilityLabel={t('courseDetail.topicA11y', {
              name: topic.name,
              importance: topic.importance,
              difficulty: topic.difficulty,
              minutes: topic.minutes,
              page: topic.sourcePage ?? '—',
            })}
            style={styles.topicCard}
          >
            <View style={styles.topicHeader}>
              <Text style={styles.topicIndex}>{`${index + 1}.`}</Text>
              <Text style={styles.topicName}>{topic.name}</Text>
            </View>
            {topic.summary ? <Text style={styles.topicSummary}>{topic.summary}</Text> : null}
            <View style={styles.chipsRow}>
              <Chip
                label={t('courseDetail.importance', { value: topic.importance })}
                tone="primary"
              />
              <Chip label={t('courseDetail.difficulty', { value: topic.difficulty })} />
              <Chip label={t('courseDetail.minutes', { minutes: topic.minutes })} />
              {topic.sourcePage !== null ? (
                <Chip label={t('courseDetail.page', { page: topic.sourcePage })} tone="info" />
              ) : null}
              {topic.mastery > 0 ? (
                <Chip label={formatPercent(topic.mastery, locale)} tone="success" />
              ) : null}
            </View>
          </Card>
        ))}
      </ScrollView>

      {showPlanAction ? (
        <View style={styles.footer}>
          {actionError ? <ErrorBanner message={actionError} style={styles.footerBanner} /> : null}
          <Button
            label={
              generatingPlan ? t('courseDetail.generatingPlan') : t('courseDetail.generatePlan')
            }
            onPress={() => {
              void handleGeneratePlan();
            }}
            disabled={!canGenerate}
            loading={generatingPlan}
            fullWidth
          />
          {!canGenerate ? (
            <Text style={styles.footerHelper}>{t('courseDetail.generateDisabled')}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing[3],
    paddingBottom: spacing[2],
    gap: spacing[2],
  },
  backButton: {
    paddingHorizontal: spacing[2],
  },
  headerTitle: {
    flex: 1,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h3,
    lineHeight: typography.lineHeights.h3,
    fontWeight: typography.weights.bold,
    color: colors.text,
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing[8],
    gap: spacing[3],
  },
  banner: {
    marginBottom: spacing[1],
  },
  courseCard: {
    gap: spacing[3],
  },
  courseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  courseColorDot: {
    width: 12,
    height: 12,
    borderRadius: radii.full,
  },
  courseName: {
    flex: 1,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h2,
    lineHeight: typography.lineHeights.h2,
    fontWeight: typography.weights.bold,
    color: colors.text,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing[2],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing[2],
    gap: spacing[2],
  },
  sectionTitle: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h3,
    lineHeight: typography.lineHeights.h3,
    fontWeight: typography.weights.semibold,
    color: colors.text,
  },
  emptyBlock: {
    paddingVertical: spacing[5],
  },
  materialCard: {
    gap: spacing[3],
  },
  materialRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
  },
  flexOne: {
    flex: 1,
    gap: spacing[1],
  },
  materialName: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    fontWeight: typography.weights.semibold,
    color: colors.text,
  },
  metaText: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textMuted,
  },
  progressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.skeleton,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  progressLabel: {
    minWidth: 44,
    textAlign: 'right',
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textSecondary,
  },
  failedWrap: {
    gap: spacing[2],
  },
  failedText: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    color: colors.danger,
  },
  failedActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  parsingText: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    color: colors.textSecondary,
  },
  topicCard: {
    gap: spacing[2],
  },
  topicHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
  },
  topicIndex: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    fontWeight: typography.weights.bold,
    color: colors.primary,
  },
  topicName: {
    flex: 1,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    fontWeight: typography.weights.semibold,
    color: colors.text,
  },
  topicSummary: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    color: colors.textSecondary,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    backgroundColor: colors.surface,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing[3],
    paddingBottom: spacing[4],
    gap: spacing[2],
  },
  footerBanner: {
    marginBottom: spacing[1],
  },
  footerHelper: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  skeletonTitle: {
    marginTop: spacing[2],
  },
  skeletonGap: {
    marginTop: spacing[1],
  },
});
