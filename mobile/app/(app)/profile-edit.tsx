import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useApi } from '../../src/api/hooks';
import {
  Avatar, Badge, Button, Card, Chip, ErrorState, Notice, ScreenContainer, SectionTitle, SelectField, SkeletonList, Text, TextInput, useToast,
} from '../../src/components';
import {
  AVATARS, BIO_LIMIT, INTEREST_LIMIT, NAME_LIMIT, VISIBILITY, displayNameLocked, useFeaturedOptions, useProfile, useSocialWrites,
  type ProfileVisibility,
} from '../../src/features/social/api';
import { colors, radius, spacing } from '../../src/theme';

const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY) as ProfileVisibility[]).map((value) => ({ value, label: VISIBILITY[value] }));
const NO_FEATURE = 'none';

/** Owner profile editing, one field per save, with the server's limits shown up front. */
export default function ProfileEdit() {
  const toast = useToast();
  const { api } = useApi();
  const profile = useProfile(null);
  const { updateProfile } = useSocialWrites();
  const featured = useFeaturedOptions(true);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [interestQuery, setInterestQuery] = useState('');
  const [avatar, setAvatar] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const p = profile.data;
  useEffect(() => {
    if (!p || ready) return;
    setName(p.display_name); setBio(p.bio); setTags([...p.interest_tags]); setAvatar(p.avatar);
    setReady(true);
  }, [p, ready]);

  const suggestions = useMemo(() => {
    const term = interestQuery.trim().toLowerCase();
    if (!p?.interests || tags.length >= INTEREST_LIMIT) return [];
    return p.interests.filter((tag) => !tags.includes(tag) && (!term || tag.toLowerCase().includes(term))).slice(0, term ? 12 : 8);
  }, [p, tags, interestQuery]);

  if (profile.isPending || !ready) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={3} label="Loading profile" /></ScreenContainer>;
  if (profile.isError || !p) return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(profile.error)} onRetry={() => void profile.refetch()} /></ScreenContainer>;

  async function save(field: string, body: Record<string, unknown>, message: string) {
    setSaving(field);
    setErrors((current) => ({ ...current, [field]: null }));
    try {
      await updateProfile.mutateAsync(body);
      toast.show(message, 'success');
    } catch (error) {
      setErrors((current) => ({ ...current, [field]: describeError(error) }));
      if (field === 'avatar') void profile.refetch();
    } finally {
      setSaving(null);
    }
  }

  const nameLocked = displayNameLocked(p);
  const bioLength = Array.from(bio).length;

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Card>
        <SectionTitle title="Display name" />
        <TextInput label="Display name" value={name} maxLength={NAME_LIMIT} editable={!nameLocked} onChangeText={setName} error={errors.name ?? undefined}
          hint={nameLocked ? `You can change it again on ${new Date(p.display_name_next_change_at!).toLocaleString()}.` : 'You can change your display name once every 14 days.'} />
        <Button label="Save display name" variant="secondary" loading={saving === 'name'} disabled={nameLocked || !name.trim() || name.trim() === p.display_name}
          onPress={() => void save('name', { display_name: name.trim() }, 'Display name saved.')} />
      </Card>

      <Card>
        <SectionTitle title="Bio" />
        <TextInput label="Bio" value={bio} multiline onChangeText={(value) => setBio(Array.from(value).slice(0, BIO_LIMIT).join(''))}
          hint={`${bioLength} / ${BIO_LIMIT}`} error={errors.bio ?? undefined} />
        <Button label="Save bio" variant="secondary" loading={saving === 'bio'} disabled={bio === p.bio} onPress={() => void save('bio', { bio }, 'Bio saved.')} />
      </Card>

      <Card>
        <SectionTitle title="Interests" action={<Text tone="muted">{tags.length} / {INTEREST_LIMIT}</Text>} />
        <View style={styles.wrap}>
          {tags.length ? tags.map((tag) => <Chip key={tag} label={`${tag}  ✕`} accessibilityLabel={`Remove ${tag}`} selected onPress={() => setTags(tags.filter((item) => item !== tag))} />)
            : <Text tone="muted">No interests yet.</Text>}
        </View>
        {tags.length < INTEREST_LIMIT ? (
          <>
            <TextInput label="Find an interest" value={interestQuery} onChangeText={setInterestQuery} autoCorrect={false} placeholder="e.g. Biology" />
            <View style={styles.wrap}>
              {suggestions.map((tag) => <Chip key={tag} label={tag} icon="add" onPress={() => { setTags([...tags, tag]); setInterestQuery(''); }} />)}
            </View>
          </>
        ) : <Text variant="caption" tone="muted">Remove an interest to add another.</Text>}
        <Notice message={errors.tags ?? null} />
        <Button label="Save interests" variant="secondary" loading={saving === 'tags'} disabled={JSON.stringify(tags) === JSON.stringify(p.interest_tags)}
          onPress={() => void save('tags', { interest_tags: tags }, 'Interests saved.')} />
      </Card>

      <Card>
        <SectionTitle title="Profile picture" action={<Badge label={`${p.avatar_changes_remaining ?? 0} changes left this hour`} tone="neutral" />} />
        <View style={styles.avatars} accessibilityRole="radiogroup" accessibilityLabel="Profile picture">
          {AVATARS.map((item) => (
            <Pressable key={item} accessibilityRole="radio" accessibilityLabel={item} accessibilityState={{ selected: avatar === item }}
              onPress={() => setAvatar(item)} style={[styles.avatarChoice, avatar === item && styles.avatarOn]}>
              <Avatar baseUrl={api.baseUrl} avatar={item} size={52} />
            </Pressable>
          ))}
        </View>
        {!p.avatar_changes_remaining && p.avatar_next_change_at ? (
          <Text variant="caption" tone="muted">Next change available {new Date(p.avatar_next_change_at).toLocaleTimeString()}.</Text>
        ) : null}
        <Notice message={errors.avatar ?? null} />
        <Button label="Save picture" variant="secondary" loading={saving === 'avatar'} disabled={avatar === p.avatar || !p.avatar_changes_remaining}
          onPress={() => void save('avatar', { avatar }, 'Profile picture saved.')} />
      </Card>

      <Card>
        <SectionTitle title="Privacy" />
        <SelectField label="Profile visibility" value={p.visibility ?? 'public'} options={VISIBILITY_OPTIONS} disabled={saving === 'visibility'}
          onChange={(visibility) => void save('visibility', { visibility }, 'Profile visibility saved.')} />
        <Notice message={errors.visibility ?? null} />
      </Card>

      <Card>
        <SectionTitle title="Featured deck" />
        {featured.isError ? <Notice message="Your public decks could not be loaded." /> : (
          <SelectField label="Featured deck" value={p.featured_deck_id ? String(p.featured_deck_id) : NO_FEATURE}
            disabled={featured.isPending || saving === 'featured'}
            options={[{ value: NO_FEATURE, label: 'No featured deck' }, ...(featured.data ?? []).map((deck) => ({ value: String(deck.id), label: deck.title }))]}
            onChange={(value) => void save('featured', { featured_deck_id: value === NO_FEATURE ? null : Number(value) }, 'Featured deck saved.')} />
        )}
        <Text variant="caption" tone="muted">Only your public decks can be featured.</Text>
        <Notice message={errors.featured ?? null} />
      </Card>
      <Text variant="caption" style={{ color: colors.muted }}>Changes appear on the website and to friends after they refresh.</Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  avatars: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  avatarChoice: { padding: 3, borderRadius: radius.pill, borderWidth: 2, borderColor: 'transparent' },
  avatarOn: { borderColor: colors.primary },
});
