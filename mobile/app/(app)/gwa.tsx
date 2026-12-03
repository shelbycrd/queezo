import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useApi } from '../../src/api/hooks';
import { Badge, Button, Card, IconButton, Notice, ProgressBar, ScreenContainer, Stat, StatGrid, Text, TextInput } from '../../src/components';
import {
  MAX_COURSES, SUBJECT_LIMIT, courseErrors, formatGradeDisplay, normalizeGradeInput, requestBody, shareText,
  type CourseDraft, type GwaSummary,
} from '../../src/features/gwa/logic';
import { colors, radius, spacing } from '../../src/theme';

let counter = 0;
const emptyCourse = (): CourseDraft => ({ id: ++counter, subject: '', units: '', grade: '' });

/** Stateless calculator: inputs stay on the device, the GWA service does the Decimal maths. */
export default function Gwa() {
  const { api } = useApi();
  const [courses, setCourses] = useState<CourseDraft[]>([emptyCourse()]);
  const [summary, setSummary] = useState<GwaSummary | null>(null);
  const [pending, setPending] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (id: number, change: Partial<CourseDraft>) => {
    setCourses((list) => list.map((course) => (course.id === id ? { ...course, ...change } : course)));
    setSummary(null);
  };
  const add = () => { if (!pending && courses.length < MAX_COURSES) { setCourses([...courses, emptyCourse()]); setSummary(null); } };
  const remove = (id: number) => { if (!pending && courses.length > 1) { setCourses(courses.filter((course) => course.id !== id)); setSummary(null); } };
  const clear = () => { setCourses([emptyCourse()]); setSummary(null); setAttempted(false); setError(null); };

  async function calculate() {
    if (pending) return;
    setAttempted(true);
    setError(null);
    const normalized = courses.map((course) => ({ ...course, grade: formatGradeDisplay(course.grade) }));
    setCourses(normalized);
    if (normalized.some((course) => Object.values(courseErrors(course)).some(Boolean))) {
      setError('Check the highlighted courses.');
      return;
    }
    setPending(true);
    setSummary(null);
    try {
      setSummary(await api.post<GwaSummary>('/api/gwa/calculate', requestBody(normalized)));
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setPending(false);
    }
  }

  const percentage = summary ? Math.max(0, Math.min(100, summary.percentage)) : 0;

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <View style={styles.heading}>
        <Text variant="heading" style={{ flex: 1 }}>Your courses</Text>
        <Text tone="muted" accessibilityLiveRegion="polite">{courses.length} / {MAX_COURSES} courses</Text>
      </View>
      <Text variant="caption" tone="muted">Grades use the 1.00–5.00 scale. Type “175” for 1.75.</Text>

      {courses.map((course, index) => {
        const errors = attempted ? courseErrors(course) : { units: null, grade: null, subject: null };
        return (
          <Card key={course.id}>
            <View style={styles.heading}>
              <View style={styles.number}><Text variant="label" tone="primary">{index + 1}</Text></View>
              <View style={{ flex: 1 }} />
              <IconButton icon="close" label={`Remove course ${index + 1}`} disabled={courses.length === 1 || pending} onPress={() => remove(course.id)} />
            </View>
            <TextInput label="Subject (optional)" value={course.subject} maxLength={SUBJECT_LIMIT} placeholder="e.g. Mathematics"
              onChangeText={(subject) => update(course.id, { subject })} error={errors.subject ?? undefined} />
            <View style={styles.pair}>
              <View style={{ flex: 1 }}>
                <TextInput label="Units" value={course.units} keyboardType="decimal-pad" placeholder="3" maxLength={14}
                  onChangeText={(units) => update(course.id, { units: units.replace(',', '.') })} error={errors.units ?? undefined} />
              </View>
              <View style={{ flex: 1 }}>
                <TextInput label="Grade" value={course.grade} keyboardType="decimal-pad" placeholder="1.75" maxLength={16}
                  onChangeText={(grade) => update(course.id, { grade: normalizeGradeInput(grade.replace(',', '.')) })}
                  onBlur={() => update(course.id, { grade: formatGradeDisplay(course.grade) })} error={errors.grade ?? undefined} />
              </View>
            </View>
          </Card>
        );
      })}

      <Button label="Add course" icon="add" variant="secondary" disabled={courses.length >= MAX_COURSES || pending} onPress={add} />
      <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>Up to {MAX_COURSES} courses</Text>
      <Notice message={error} />
      <Button label={pending ? 'Calculating…' : "What's my GWA?"} icon="calculator-outline" loading={pending} onPress={() => void calculate()} />
      <Button label="Clear" variant="outline" disabled={pending} onPress={clear} />

      {summary ? (
        <Card style={!summary.is_passing ? { borderColor: colors.errorLine } : undefined}>
          <Text variant="caption" tone="muted">Your GWA</Text>
          <Text variant="display" accessibilityLabel={`Your GWA is ${summary.gwa_display}, ${summary.classification}`}>{summary.gwa_display}</Text>
          <Badge label={summary.classification} tone={summary.is_passing ? (summary.honor ? 'success' : 'info') : 'danger'} />
          <StatGrid>
            <Stat label="Courses" value={summary.course_count} />
            <Stat label="Total units" value={summary.total_units} />
          </StatGrid>
          <View style={styles.heading}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>Grade scale</Text>
            <Text variant="bodyStrong">{percentage.toFixed(2)}%</Text>
          </View>
          <ProgressBar label="Grade scale score" value={percentage} max={100} color={summary.is_passing ? colors.primary : colors.errorText} />
          <Text variant="caption" tone="muted">1.00 = 100% · 5.00 = 0%. Visual grade scale.</Text>
          {summary.failed_course_count ? (
            <Notice tone="info" message={`${summary.failed_course_count} ${summary.failed_course_count === 1 ? 'course is' : 'courses are'} above 3.00. Honor standing here uses your overall GWA.`} />
          ) : null}
          <Button label="Share result" icon="share-outline" variant="outline" onPress={() => void Share.share({ message: shareText(summary) })} />
        </Card>
      ) : (
        <Card>
          <Text variant="display" tone="muted" style={{ textAlign: 'center' }}>∑</Text>
          <Text variant="bodyStrong" style={{ textAlign: 'center' }}>Your result belongs here.</Text>
          <Text tone="muted" style={{ textAlign: 'center' }}>Add a course and calculate your GWA.</Text>
        </Card>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  number: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center' },
});
