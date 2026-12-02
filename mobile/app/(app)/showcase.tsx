import { Redirect } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  Badge, BottomSheet, Button, Card, ConfirmDialog, Divider, EmptyState, ErrorState, IconButton,
  ListItem, LoadingIndicator, Logo, Modal, Notice, ScreenContainer, ScreenHeader, SkeletonList, Text, TextInput, useToast,
} from '../../src/components';
import { colors, spacing } from '../../src/theme';

/** Development-only gallery. In production builds this route redirects home and is never linked. */
export default function Showcase() {
  if (!__DEV__) return <Redirect href="/" />;
  return <ShowcaseBody />;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  );
}

function ShowcaseBody() {
  const toast = useToast();
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [text, setText] = useState('');
  const [password, setPassword] = useState('');

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <ScreenHeader title="Design system" subtitle="Development only" trailing={<Logo size={48} />} />

      <Section title="Typography">
        <Text variant="display">Display</Text>
        <Text variant="title">Title</Text>
        <Text variant="heading">Heading</Text>
        <Text>Body text</Text>
        <Text tone="muted">Muted body text</Text>
        <Text variant="caption" tone="muted">Caption</Text>
      </Section>

      <Section title="Colors">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {(['background', 'surface', 'lavender', 'line', 'primary', 'ink', 'errorBg', 'successBg'] as const).map((k) => (
            <View key={k} style={{ alignItems: 'center', gap: spacing.xs }}>
              <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: colors[k], borderWidth: 1, borderColor: colors.line }} />
              <Text variant="caption" tone="muted">{k}</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="Buttons">
        <Button label="Primary" onPress={() => toast.show('Primary pressed', 'info')} />
        <Button label="Secondary" variant="secondary" onPress={() => undefined} />
        <Button label="Outline" variant="outline" icon="add" onPress={() => undefined} />
        <Button label="Destructive" variant="destructive" onPress={() => undefined} />
        <Button label="Loading" loading onPress={() => undefined} />
        <Button label="Disabled" disabled onPress={() => undefined} />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <IconButton icon="heart-outline" label="Favourite" onPress={() => undefined} />
          <IconButton icon="settings-outline" label="Settings" onPress={() => undefined} />
        </View>
      </Section>

      <Section title="Inputs">
        <TextInput label="Label" value={text} onChangeText={setText} hint="Helper text" />
        <TextInput label="Password" value={password} onChangeText={setPassword} secureTextEntry />
        <TextInput label="With error" value="" onChangeText={() => undefined} error="This field is required." />
      </Section>

      <Section title="Cards, badges, list items">
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Badge label="Info" />
          <Badge label="Success" tone="success" />
          <Badge label="Danger" tone="danger" />
          <Badge label="Neutral" tone="neutral" />
        </View>
        <Card padded={false}>
          <ListItem leadingIcon="albums-outline" title="Pressable row" subtitle="With chevron" onPress={() => undefined} />
          <Divider />
          <ListItem title="Static row" subtitle="No action" trailing={<Badge label="private" tone="neutral" />} />
        </Card>
      </Section>

      <Section title="Feedback">
        <Notice message="This is an error notice." />
        <Notice tone="info" message="This is an info notice." />
        <Button label="Show success toast" variant="secondary" onPress={() => toast.show('Saved!', 'success')} />
        <Button label="Show error toast" variant="secondary" onPress={() => toast.show('Something failed', 'error')} />
      </Section>

      <Section title="Overlays">
        <Button label="Open modal" variant="outline" onPress={() => setModal(true)} />
        <Button label="Open confirmation" variant="outline" onPress={() => setConfirm(true)} />
        <Button label="Open bottom sheet" variant="outline" onPress={() => setSheet(true)} />
      </Section>

      <Section title="Loading and states">
        <LoadingIndicator label="Loading…" />
        <SkeletonList rows={2} />
        <Card><EmptyState title="Nothing here" message="Empty state example." /></Card>
        <Card><ErrorState message="Error state example." onRetry={() => undefined} /></Card>
      </Section>

      <Modal visible={modal} onClose={() => setModal(false)} title="Modal" footer={<Button label="Close" onPress={() => setModal(false)} />}>
        <Text tone="muted">Backdrop tap and the Android back button dismiss this.</Text>
      </Modal>
      <ConfirmDialog visible={confirm} destructive title="Delete?" message="This is only a demo." confirmLabel="Delete" onConfirm={() => setConfirm(false)} onCancel={() => setConfirm(false)} />
      <BottomSheet visible={sheet} onClose={() => setSheet(false)} title="Bottom sheet">
        <Text tone="muted">Sheet content scrolls when it grows.</Text>
        <Button label="Done" onPress={() => setSheet(false)} />
      </BottomSheet>
    </ScreenContainer>
  );
}
