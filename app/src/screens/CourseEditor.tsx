import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { createCourseRequestSchema, type CourseSummary } from '@review-agent/shared';
import { Button, ErrorBanner, Input } from '../components';
import { ActionSheet } from '../components/ActionSheet';
import { useCreateCourse, useUpdateCourse, useDeleteCourse } from '../hooks';
import { type TranslationKey, useI18n } from '../i18n';
import { colors, courseColors, type CourseColorKey } from '../theme';
import { getErrorMessage } from './errorMessages';

const swatches: Record<CourseColorKey, TranslationKey> = {
  slate: 'courses.colorSlate',
  blue: 'courses.colorBlue',
  teal: 'courses.colorTeal',
  amber: 'courses.colorAmber',
  rose: 'courses.colorRose',
  violet: 'courses.colorViolet',
};

export function CourseEditor({
  course,
  onClose,
}: {
  course: CourseSummary | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(course?.name ?? '');
  const [examDate, setExamDate] = useState(course?.examDate ?? '');
  const [credits, setCredits] = useState(String(course?.credits ?? 1));
  const [color, setColor] = useState(course?.color ?? courseColors.teal.solid);
  const [submitted, setSubmitted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const create = useCreateCourse();
  const update = useUpdateCourse();
  const remove = useDeleteCourse();
  const busy = create.isPending || update.isPending || remove.isPending;
  const failure = deleting ? remove.error : course ? update.error : create.error;

  const value = createCourseRequestSchema.safeParse({
    name,
    examDate: examDate.trim(),
    credits: Number(credits.replace(',', '.')),
    color,
  });
  const problems = !value.success && submitted ? value.error.flatten().fieldErrors : {};
  function save() {
    setSubmitted(true);
    if (!value.success || busy) return;
    if (course) update.mutate({ id: course.id, changes: value.data }, { onSuccess: onClose });
    else create.mutate(value.data, { onSuccess: onClose });
  }

  return (
    <ActionSheet
      busy={busy}
      onClose={() => (deleting ? setDeleting(false) : onClose())}
      title={t(
        deleting ? 'courses.deleteTitle' : course ? 'courses.editCourse' : 'courses.newCourse',
      )}
    >
      {failure && <ErrorBanner message={getErrorMessage(failure, t)} />}
      {deleting && course ? (
        <>
          <Text style={styles.courseName}>{course.name}</Text>
          <Text style={styles.message}>{t('courses.deleteBody')}</Text>
          <Button
            variant="danger"
            loading={busy}
            label={t(busy ? 'courses.deleting' : 'courses.delete')}
            onPress={() => remove.mutate(course.id, { onSuccess: onClose })}
          />
        </>
      ) : (
        <>
          <Input
            label={t('courses.courseName')}
            required
            placeholder={t('courses.courseNamePlaceholder')}
            autoFocus
            value={name}
            maxLength={120}
            onChangeText={setName}
            editable={!busy}
            error={problems.name ? t('courses.nameError') : null}
          />
          <Input
            label={t('courses.examDate')}
            required
            value={examDate}
            placeholder={t('courses.examPlaceholder')}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setExamDate}
            editable={!busy}
            error={problems.examDate ? t('courses.dateError') : null}
            leftAccessory={
              <Ionicons name="calendar-outline" size={18} color={colors.textSecondary} />
            }
          />
          <Input
            label={t('courses.credits')}
            value={credits}
            keyboardType="decimal-pad"
            onChangeText={setCredits}
            editable={!busy}
            helperText={t('courses.creditsHelper')}
            error={problems.credits ? t('courses.creditsError') : null}
          />
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>{t('courses.color')}</Text>
            <View accessibilityRole="radiogroup" style={styles.swatches}>
              {(Object.keys(swatches) as CourseColorKey[]).map((key) => {
                const code = courseColors[key].solid;
                const selected = color.toUpperCase() === code;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={t('courses.selectColorA11y', { color: t(swatches[key]) })}
                    onPress={() => setColor(code)}
                    disabled={busy}
                    style={[styles.swatch, selected && { borderColor: code }]}
                  >
                    <View style={[styles.dot, { backgroundColor: code }]}>
                      {selected && <Ionicons name="checkmark" size={19} color="white" />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Button
            loading={busy}
            label={t(
              busy ? 'courses.saving' : course ? 'courses.saveButton' : 'courses.createButton',
            )}
            onPress={save}
          />
          {course && (
            <Button
              variant="ghost"
              disabled={busy}
              labelStyle={{ color: colors.danger }}
              label={t('courses.delete')}
              onPress={() => setDeleting(true)}
            />
          )}
        </>
      )}
    </ActionSheet>
  );
}
const styles = StyleSheet.create({
  swatches: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    maxWidth: 350,
  },
  swatch: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  message: { fontSize: 16, lineHeight: 24, color: colors.textSecondary },
  courseName: { fontSize: 18, fontWeight: '600', color: colors.text },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
});
