import { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import type { JobStatusData } from '../../../shared/contracts';
import {
  ContentApiError,
  getContentClient,
  type ContentClient,
  type PickedPdfFile,
} from '../api/contentClient';
import { Button, Card, ErrorBanner, Input } from '../components';
import { useI18n } from '../i18n';
import { colors, layout, radii, spacing, typography } from '../theme';
import { getErrorMessage } from './errorMessages';

const MAX_FILE_BYTES = 20 * 1024 * 1024;

type UploadPhase = 'idle' | 'uploading' | 'parsing' | 'ready' | 'failed';

interface ManualFieldErrors {
  name?: string;
  importance?: string;
  difficulty?: string;
  minutes?: string;
  sourcePage?: string;
}

export interface UploadMaterialScreenProps {
  courseId: string;
  courseName?: string;
  client?: ContentClient;
  initialManualTopicOpen?: boolean;
  onBack?: () => void;
  onViewOutline?: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

/**
 * Screen 4 — Upload material (Sprint 2.4).
 * Picks a PDF via expo-document-picker, uploads with FormData (no manual Content-Type),
 * polls GET /jobs/:id every 2.5 s, supports retry and the manual-topic fallback modal.
 */
export function UploadMaterialScreen({
  courseId,
  courseName,
  client,
  initialManualTopicOpen = false,
  onBack,
  onViewOutline,
}: UploadMaterialScreenProps) {
  const { t } = useI18n();
  const api = client ?? getContentClient();

  const [selectedFile, setSelectedFile] = useState<PickedPdfFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [job, setJob] = useState<JobStatusData | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [readyInfo, setReadyInfo] = useState<{
    pageCount: number | null;
    topicCount: number;
  } | null>(null);
  const [resolvedCourseName, setResolvedCourseName] = useState(courseName ?? '');

  const [manualOpen, setManualOpen] = useState(Boolean(initialManualTopicOpen));
  const [manualName, setManualName] = useState('');
  const [manualSummary, setManualSummary] = useState('');
  const [manualImportance, setManualImportance] = useState('3');
  const [manualDifficulty, setManualDifficulty] = useState('3');
  const [manualMinutes, setManualMinutes] = useState('30');
  const [manualSourcePage, setManualSourcePage] = useState('');
  const [manualSaving, setManualSaving] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualFieldErrors, setManualFieldErrors] = useState<ManualFieldErrors>({});

  useEffect(() => {
    if (initialManualTopicOpen) {
      setManualOpen(true);
    }
  }, [initialManualTopicOpen]);

  useEffect(() => {
    if (courseName || resolvedCourseName) {
      return;
    }
    let cancelled = false;
    api
      .getCourse(courseId)
      .then((course) => {
        if (!cancelled) {
          setResolvedCourseName(course.name);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, courseId, courseName, resolvedCourseName]);

  const handlePickFile = useCallback(async () => {
    setFileError(null);
    setActionError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) {
        return;
      }
      const asset = result.assets?.[0];
      if (!asset) {
        return;
      }

      const picked: PickedPdfFile = {
        uri: asset.uri,
        name: asset.name,
        size: asset.size ?? null,
        mimeType: asset.mimeType ?? null,
        file: (asset as { file?: unknown }).file,
      };

      const isPdfType = (picked.mimeType ?? '').toLowerCase() === 'application/pdf';
      const isPdfName = picked.name.toLowerCase().endsWith('.pdf');
      if (!isPdfType && !isPdfName) {
        setSelectedFile(null);
        setFileError(t('upload.invalidType'));
        return;
      }
      if (typeof picked.size === 'number' && picked.size > MAX_FILE_BYTES) {
        setSelectedFile(null);
        setFileError(t('upload.tooLarge'));
        return;
      }

      setSelectedFile(picked);
      setPhase('idle');
      setJob(null);
      setJobError(null);
      setReadyInfo(null);
    } catch {
      setFileError(t('errors.unknown'));
    }
  }, [t]);

  const handleUpload = useCallback(async () => {
    if (!selectedFile || phase === 'uploading' || phase === 'parsing') {
      return;
    }
    setActionError(null);
    setJobError(null);
    setFileError(null);
    setReadyInfo(null);
    setPhase('uploading');

    try {
      const response = await api.uploadMaterial(courseId, selectedFile);
      setJob({
        id: response.jobId,
        type: 'PARSE_AND_EXTRACT',
        status: 'PENDING',
        progress: 0,
        stage: 'queued',
        materialId: response.materialId,
        courseId,
        error: null,
        errorCode: null,
        updatedAt: new Date().toISOString(),
      });
      setPhase('parsing');
    } catch (error) {
      if (error instanceof ContentApiError && error.code === 'INVALID_FILE_TYPE') {
        setFileError(t('upload.invalidType'));
        setPhase('idle');
      } else if (error instanceof ContentApiError && error.code === 'FILE_TOO_LARGE') {
        setFileError(t('upload.tooLarge'));
        setPhase('idle');
      } else {
        setActionError(getErrorMessage(error, t));
        setPhase('failed');
      }
    }
  }, [api, courseId, phase, selectedFile, t]);

  const jobId = job?.id ?? null;

  // Poll the job every 2.5 s while PENDING/PROCESSING; stop on READY/FAILED or unmount.
  useEffect(() => {
    if (phase !== 'parsing' || !jobId) {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async (): Promise<void> => {
      try {
        const next = await api.getJob(jobId);
        if (cancelled) {
          return;
        }
        setJob(next);

        if (next.status === 'READY') {
          try {
            const { topics, materials } = await api.getCourse(courseId);
            if (!cancelled) {
              const material = materials.find((item) => item.id === next.materialId);
              setReadyInfo({
                pageCount: material?.pageCount ?? null,
                topicCount: topics.filter((topic) => topic.materialId === next.materialId).length,
              });
            }
          } catch {
            // Counts are informative only; ignore refresh errors after READY.
          } finally {
            // Changing phase unmounts this poller, so finish reading the counts first.
            if (!cancelled) setPhase('ready');
          }
          return;
        }

        if (next.status === 'FAILED') {
          setPhase('failed');
          setJobError(next.error ?? t('upload.jobFailed'));
          return;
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
  }, [phase, jobId, api, courseId, t]);

  const handleRetry = useCallback(async () => {
    setActionError(null);
    setJobError(null);
    if (!job) {
      await handleUpload();
      return;
    }
    // Hide retry actions immediately but don't poll the previous FAILED job during the POST.
    setJob(null);
    setPhase('parsing');
    try {
      const result = await api.retryJob(job.id);
      setJob({
        ...job,
        id: result.jobId,
        status: result.status,
        stage: 'queued',
        progress: 0,
        error: null,
        errorCode: null,
      });
    } catch (error) {
      setJob(job);
      setPhase('failed');
      setJobError(getErrorMessage(error, t));
    }
  }, [api, handleUpload, job, t]);

  const resetForAnother = (): void => {
    setSelectedFile(null);
    setFileError(null);
    setPhase('idle');
    setJob(null);
    setJobError(null);
    setActionError(null);
    setReadyInfo(null);
  };

  const handleSaveManual = async (): Promise<void> => {
    const name = manualName.trim();
    const importance = Number(manualImportance);
    const difficulty = Number(manualDifficulty);
    const minutes = Number(manualMinutes);
    const sourcePage = manualSourcePage.trim() === '' ? undefined : Number(manualSourcePage);
    const invalidMessage = t('errors.validation');

    const errors: ManualFieldErrors = {};
    if (!name) {
      errors.name = invalidMessage;
    }
    if (!Number.isInteger(importance) || importance < 1 || importance > 5) {
      errors.importance = invalidMessage;
    }
    if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
      errors.difficulty = invalidMessage;
    }
    if (!Number.isInteger(minutes) || minutes < 10 || minutes > 240) {
      errors.minutes = invalidMessage;
    }
    if (sourcePage !== undefined && (!Number.isInteger(sourcePage) || sourcePage < 1)) {
      errors.sourcePage = invalidMessage;
    }

    setManualFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setManualSaving(true);
    setManualError(null);
    try {
      await api.createManualTopic(courseId, {
        name,
        summary: manualSummary.trim() || undefined,
        importance,
        difficulty,
        minutes,
        sourcePage,
      });
      setManualOpen(false);
      setManualName('');
      setManualSummary('');
      setManualImportance('3');
      setManualDifficulty('3');
      setManualMinutes('30');
      setManualSourcePage('');
      setManualFieldErrors({});
      if (onViewOutline) {
        onViewOutline();
      }
    } catch (error) {
      setManualError(getErrorMessage(error, t));
    } finally {
      setManualSaving(false);
    }
  };

  const stepIndex =
    phase === 'uploading'
      ? 0
      : phase === 'parsing'
        ? job?.stage === 'extracting_topics'
          ? 2
          : 1
        : phase === 'ready'
          ? 3
          : -1;
  const stepLabels = [t('upload.stepsUpload'), t('upload.stepsParse'), t('upload.stepsExtract')];
  const progress =
    phase === 'ready'
      ? 100
      : Math.min(100, Math.max(0, job?.progress ?? (phase === 'uploading' ? 5 : 0)));
  const progressWidth = `${progress}%` as DimensionValue;

  const renderFileCard = (removable: boolean) => (
    <Card variant="outlined" style={styles.fileCard}>
      <Text numberOfLines={2} style={styles.fileName}>
        {selectedFile?.name ?? ''}
      </Text>
      {typeof selectedFile?.size === 'number' ? (
        <Text style={styles.hint}>{formatFileSize(selectedFile.size)}</Text>
      ) : null}
      {removable ? (
        <Button
          label={t('upload.remove')}
          variant="ghost"
          size="sm"
          disabled={phase === 'uploading'}
          onPress={() => setSelectedFile(null)}
        />
      ) : null}
    </Card>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        {onBack ? (
          <Button label={t('common.back')} variant="ghost" size="sm" onPress={onBack} />
        ) : null}
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('upload.title')}
          </Text>
          <Text style={styles.subtitle}>
            {t('upload.subtitle', { course: resolvedCourseName || '…' })}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {(phase === 'idle' || phase === 'uploading') && !selectedFile ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('upload.choosePdfA11y')}
              disabled={phase === 'uploading'}
              onPress={() => {
                void handlePickFile();
              }}
              style={({ pressed }) => [styles.pickerCard, pressed && styles.pressed]}
            >
              <Card variant="outlined" style={styles.pickerInner}>
                <Text style={styles.pickerTitle}>{t('upload.choosePdf')}</Text>
                <Text style={styles.hint}>{t('upload.uploadHint')}</Text>
              </Card>
            </Pressable>
            {fileError ? <Text style={styles.fieldError}>{fileError}</Text> : null}
            <Button
              label={t('upload.manualTopics')}
              variant="ghost"
              fullWidth
              disabled={phase === 'uploading'}
              onPress={() => setManualOpen(true)}
            />
          </>
        ) : null}

        {(phase === 'idle' || phase === 'uploading') && selectedFile ? (
          <>
            {renderFileCard(true)}
            {fileError ? <Text style={styles.fieldError}>{fileError}</Text> : null}
            {actionError ? <ErrorBanner message={actionError} style={styles.banner} /> : null}
            <View style={styles.actions}>
              <Button
                label={phase === 'uploading' ? t('upload.uploading') : t('upload.uploadAndParse')}
                onPress={() => {
                  void handleUpload();
                }}
                loading={phase === 'uploading'}
                disabled={phase === 'uploading'}
                fullWidth
              />
              <Button
                label={t('upload.reselect')}
                variant="secondary"
                disabled={phase === 'uploading'}
                onPress={() => {
                  void handlePickFile();
                }}
                fullWidth
              />
            </View>
          </>
        ) : null}

        {(phase === 'parsing' || phase === 'uploading') && selectedFile ? (
          <Card variant="outlined" style={styles.progressCard}>
            <Text style={styles.fileName} numberOfLines={2}>
              {selectedFile.name}
            </Text>
            <View style={styles.stepsRow}>
              {stepLabels.map((label, index) => {
                const done = stepIndex > index;
                const active = stepIndex === index;
                return (
                  <View key={label} style={styles.stepItem}>
                    <View
                      style={[
                        styles.stepDot,
                        (done || active) && styles.stepDotActive,
                        active && styles.stepDotCurrent,
                      ]}
                    />
                    <Text style={[styles.stepLabel, (done || active) && styles.stepLabelActive]}>
                      {label}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityValue={{
                min: 0,
                max: 100,
                now: progress,
                text: t('upload.percent', { percent: progress }),
              }}
              style={styles.progressTrack}
            >
              <View style={[styles.progressFill, { width: progressWidth }]} />
            </View>
            <Text style={styles.progressText}>{t('upload.percent', { percent: progress })}</Text>
            <Text style={styles.hint}>{t('upload.parsingIndeterminate')}</Text>
            <Text style={styles.backgroundNote}>{t('upload.backgroundNote')}</Text>
          </Card>
        ) : null}

        {phase === 'failed' ? (
          <>
            {selectedFile ? renderFileCard(false) : null}
            <ErrorBanner
              title={t('upload.failedTitle')}
              message={jobError ?? actionError ?? t('upload.failedBody')}
              onRetry={() => {
                void handleRetry();
              }}
              retryLabel={t('upload.retry')}
              style={styles.banner}
            />
            <Button
              label={t('upload.manualTopics')}
              variant="secondary"
              fullWidth
              onPress={() => setManualOpen(true)}
            />
          </>
        ) : null}

        {phase === 'ready' ? (
          <>
            <Card variant="subtle" style={styles.readyCard}>
              <Text style={styles.readyTitle}>{t('upload.readyTitle')}</Text>
              <Text style={styles.readyMeta}>
                {t('upload.readyMeta', {
                  pages: readyInfo?.pageCount ?? '—',
                  topics: readyInfo?.topicCount ?? '—',
                })}
              </Text>
            </Card>
            <View style={styles.actions}>
              <Button
                label={t('upload.viewOutline')}
                onPress={onViewOutline}
                disabled={!onViewOutline}
                fullWidth
              />
              <Button
                label={t('upload.uploadAnother')}
                variant="secondary"
                onPress={resetForAnother}
                fullWidth
              />
            </View>
          </>
        ) : null}
      </ScrollView>

      <Modal
        visible={manualOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!manualSaving) {
            setManualOpen(false);
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text accessibilityRole="header" style={styles.modalTitle}>
              {t('upload.manualModalTitle')}
            </Text>
            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
            >
              {manualError ? <ErrorBanner message={manualError} style={styles.banner} /> : null}
              <Input
                label={t('upload.topicName')}
                value={manualName}
                onChangeText={setManualName}
                required
                error={manualFieldErrors.name ?? null}
              />
              <Input
                label={t('upload.topicSummary')}
                value={manualSummary}
                onChangeText={setManualSummary}
                multiline
              />
              <Input
                label={t('upload.importance')}
                value={manualImportance}
                onChangeText={setManualImportance}
                keyboardType="number-pad"
                required
                error={manualFieldErrors.importance ?? null}
              />
              <Input
                label={t('upload.difficulty')}
                value={manualDifficulty}
                onChangeText={setManualDifficulty}
                keyboardType="number-pad"
                required
                error={manualFieldErrors.difficulty ?? null}
              />
              <Input
                label={t('upload.minutes')}
                value={manualMinutes}
                onChangeText={setManualMinutes}
                keyboardType="number-pad"
                required
                error={manualFieldErrors.minutes ?? null}
              />
              <Input
                label={t('upload.sourcePage')}
                value={manualSourcePage}
                onChangeText={setManualSourcePage}
                keyboardType="number-pad"
                error={manualFieldErrors.sourcePage ?? null}
              />
            </ScrollView>
            <View style={styles.modalActions}>
              <Button
                label={t('common.cancel')}
                variant="secondary"
                disabled={manualSaving}
                onPress={() => setManualOpen(false)}
                style={styles.flexOne}
              />
              <Button
                label={t('upload.saveTopic')}
                loading={manualSaving}
                onPress={() => {
                  void handleSaveManual();
                }}
                style={styles.flexOne}
              />
            </View>
          </View>
        </View>
      </Modal>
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
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h3,
    lineHeight: typography.lineHeights.h3,
    fontWeight: typography.weights.bold,
    color: colors.text,
  },
  subtitle: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textSecondary,
  },
  content: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing[8],
    gap: spacing[3],
  },
  banner: {
    marginBottom: spacing[1],
  },
  pickerCard: {
    borderRadius: radii.md,
  },
  pressed: {
    opacity: 0.9,
  },
  pickerInner: {
    alignItems: 'center',
    paddingVertical: spacing[8],
    gap: spacing[2],
  },
  pickerTitle: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    fontWeight: typography.weights.semibold,
    color: colors.primary,
  },
  fileCard: {
    gap: spacing[2],
  },
  fileName: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    fontWeight: typography.weights.semibold,
    color: colors.text,
  },
  hint: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textMuted,
  },
  fieldError: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    color: colors.danger,
  },
  actions: {
    gap: spacing[2],
  },
  progressCard: {
    gap: spacing[3],
  },
  stepsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[3],
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: radii.full,
    backgroundColor: colors.border,
  },
  stepDotActive: {
    backgroundColor: colors.primary,
  },
  stepDotCurrent: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
  stepLabel: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textMuted,
  },
  stepLabelActive: {
    color: colors.text,
    fontWeight: typography.weights.semibold,
  },
  progressTrack: {
    height: 10,
    borderRadius: radii.full,
    backgroundColor: colors.skeleton,
    overflow: 'hidden',
  },
  progressFill: {
    height: 10,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
  },
  progressText: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    fontWeight: typography.weights.semibold,
    color: colors.text,
  },
  backgroundNote: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textMuted,
  },
  readyCard: {
    gap: spacing[1],
  },
  readyTitle: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h3,
    lineHeight: typography.lineHeights.h3,
    fontWeight: typography.weights.bold,
    color: colors.success,
  },
  readyMeta: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    color: colors.textSecondary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing[5],
    paddingBottom: spacing[5],
    maxHeight: '90%',
    gap: spacing[3],
  },
  modalTitle: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h3,
    lineHeight: typography.lineHeights.h3,
    fontWeight: typography.weights.bold,
    color: colors.text,
  },
  modalBody: {
    gap: spacing[3],
    paddingBottom: spacing[2],
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  flexOne: {
    flex: 1,
  },
});
