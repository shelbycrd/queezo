import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { describeError } from '../../src/api/errors';
import { Button, Card, Chip, ErrorState, Notice, ScreenContainer, SkeletonList, Text, TextInput, ToggleRow, useToast } from '../../src/components';
import { useDeadlineWrites, useReminderPreferences } from '../../src/features/deadlines/api';
import { MAX_OFFSET, REMINDER_PRESETS, deviceZone, parseOffsets } from '../../src/features/deadlines/logic';
import { View } from 'react-native';
import { spacing } from '../../src/theme';

/** Account reminder defaults, shared with the website. */
export default function DeadlinePreferences() {
  const router = useRouter();
  const toast = useToast();
  const preferences = useReminderPreferences();
  const { savePreferences } = useDeadlineWrites();
  const [form, setForm] = useState<{ enabled: boolean; presets: number[]; extra: string; timezone: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (form || !preferences.data) return;
    const presetValues = REMINDER_PRESETS.map(([value]) => value);
    const offsets = preferences.data.offsets;
    setForm({
      enabled: preferences.data.enabled,
      presets: offsets.filter((value) => presetValues.includes(value)),
      extra: offsets.filter((value) => !presetValues.includes(value)).join(', '),
      timezone: preferences.data.timezone ?? '',
    });
  }, [preferences.data, form]);

  async function submit() {
    if (!form || savePreferences.isPending) return;
    const extra = parseOffsets(form.extra);
    const offsets = extra && [...new Set([...form.presets, ...extra])];
    if (!offsets || offsets.length > 5) { setError(`Use up to five reminder offsets from 0 to ${MAX_OFFSET} minutes.`); return; }
    if (form.enabled && !offsets.length) { setError('Choose at least one default reminder or turn off reminders.'); return; }
    setError(null);
    try {
      await savePreferences.mutateAsync({ enabled: form.enabled, offsets, timezone: form.timezone.trim() || null });
      toast.show('Reminder preferences saved.', 'success');
      router.back();
    } catch (failure) {
      setError(describeError(failure));
    }
  }

  if (preferences.isError) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(preferences.error)} onRetry={() => void preferences.refetch()} /></ScreenContainer>;
  }
  if (!form) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={2} label="Loading preferences" /></ScreenContainer>;

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Card>
        <ToggleRow label="Deadline reminders" hint="Applies to deadlines that use your default reminders." value={form.enabled} onChange={(enabled) => setForm({ ...form, enabled })} />
        <Text variant="label" tone="muted">Default reminders</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {REMINDER_PRESETS.map(([value, label]) => (
            <Chip key={value} label={label} selected={form.presets.includes(value)} disabled={!form.enabled}
              onPress={() => setForm({ ...form, presets: form.presets.includes(value) ? form.presets.filter((item) => item !== value) : [...form.presets, value] })} />
          ))}
        </View>
        <TextInput label="Other offsets (minutes before)" value={form.extra} keyboardType="numbers-and-punctuation" editable={form.enabled}
          placeholder="e.g. 60, 2880" onChangeText={(extra) => setForm({ ...form, extra })} hint={`Up to five reminders in total, 0 to ${MAX_OFFSET} minutes.`} />
        <TextInput label="Default time zone (optional)" value={form.timezone} autoCapitalize="none" autoCorrect={false} maxLength={80}
          placeholder={deviceZone()} onChangeText={(timezone) => setForm({ ...form, timezone })} hint="New deadlines use this zone. Leave empty to use this device's zone." />
      </Card>
      <Text variant="caption" tone="muted">Reminders show inside Queezo on Home and on the website, and as phone notifications on this device when allowed in Sounds & notifications.</Text>
      <Notice message={error} />
      <Button label="Save preferences" loading={savePreferences.isPending} onPress={() => void submit()} />
    </ScreenContainer>
  );
}
