import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { describeError } from '../../api/errors';
import { useApi } from '../../api/hooks';
import {
  AchievementBadge, Avatar, Badge, BottomSheet, Button, Card, Chip, ChipRow, ConfirmDialog, EmptyState, ErrorState, ListItem, Notice,
  SectionTitle, SelectField, SkeletonList, Text, TextInput, useToast,
} from '../../components';
import { colors, fonts, radius, spacing } from '../../theme';
import {
  REPORT_LIMIT, REPORT_REASONS, VISIBILITY, sortedAchievements, useProfile, useProfileDecks, useSocialWrites,
  type DeckSort, type Profile, type ReportReason,
} from './api';

const SORTS: { value: DeckSort; label: string }[] = [
  { value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }, { value: 'alphabetical', label: 'A–Z' },
];
const REASON_OPTIONS = (Object.keys(REPORT_REASONS) as ReportReason[]).map((value) => ({ value, label: REPORT_REASONS[value] }));

/** A profile as the website's ProfileView shows it. `username` null means the signed-in user. */
export function ProfileView({ username }: { username: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const profile = useProfile(username);
  const writes = useSocialWrites();
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [sort, setSort] = useState<DeckSort>('newest');
  const [page, setPage] = useState(1);
  const [confirmUnfriend, setConfirmUnfriend] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ReportReason>('inappropriate_bio');
  const [explanation, setExplanation] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const name = profile.data?.username ?? '';
  const decks = useProfileDecks(name, applied, sort, page);

  if (profile.isPending) return <SkeletonList rows={3} label="Loading profile" />;
  if (profile.isError || !profile.data) {
    return <ErrorState title="Profile unavailable" message={describeError(profile.error)} onRetry={() => void profile.refetch()} />;
  }
  const p: Profile = profile.data;
  const link = `${api.baseUrl}/u/${encodeURIComponent(p.username)}`;
  const achievements = sortedAchievements(p.achievements);

  async function changeFriendship(action: 'add' | 'accept' | 'decline' | 'remove') {
    try {
      if (action === 'add') await writes.requestFriend.mutateAsync(p.username);
      else if (action === 'remove') await writes.unfriend.mutateAsync(p.username);
      else await writes.respondFriend.mutateAsync({ username: p.username, decision: action });
      toast.show(action === 'add' ? 'Friend request sent.' : action === 'accept' ? 'You are now friends.' : action === 'decline' ? 'Request declined.' : 'Friend removed.', 'success');
    } catch (error) {
      toast.show(describeError(error), 'error');
    }
    setConfirmUnfriend(false);
    void profile.refetch();
  }

  async function studyTogether() {
    try {
      const room = await writes.inviteToRoom.mutateAsync(p.username);
      router.push({ pathname: '/room/[id]', params: { id: room.id } });
    } catch (error) { toast.show(describeError(error), 'error'); }
  }

  async function submitReport() {
    setReportError(null);
    try {
      await writes.report.mutateAsync({ username: p.username, reason, explanation: explanation.trim() });
      setReporting(false);
      setExplanation('');
      toast.show('Report sent. Thank you.', 'success');
    } catch (error) { setReportError(describeError(error)); }
  }

  const busy = writes.requestFriend.isPending || writes.respondFriend.isPending || writes.unfriend.isPending;

  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <View style={styles.identity}>
          <View>
            <Avatar baseUrl={api.baseUrl} avatar={p.avatar} size={68} />
            {p.friendship === 'friends' && typeof p.online === 'boolean' ? (
              <View accessibilityLabel={p.online ? 'Online' : 'Offline'} style={[styles.dot, { backgroundColor: p.online ? colors.successText : colors.lineStrong }]} />
            ) : null}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text variant="title" accessibilityRole="header" style={styles.name}>{p.display_name}</Text>
            <Text variant="caption" style={{ color: colors.secondaryInk }}>@{p.username}</Text>
            <Text variant="caption" tone="muted">Joined {new Date(p.joined_at).toLocaleDateString()}</Text>
          </View>
        </View>
        {p.bio ? <Text>{p.bio}</Text> : p.is_owner ? <Text variant="caption" tone="muted">Add a short bio so friends know what you study.</Text> : null}
        {p.interest_tags.length ? <View style={styles.wrap}>{p.interest_tags.map((tag) => <Badge key={tag} label={tag} tone="info" />)}</View> : null}
        {p.is_owner && p.visibility ? <Text variant="caption" tone="muted">{VISIBILITY[p.visibility]}</Text> : null}

        {p.is_owner ? (
          <View style={styles.wrap}>
            <Button label="Edit profile" size="small" icon="create-outline" variant="primary" fullWidth={false} onPress={() => router.push('/profile-edit')} />
            <Button label="Account" size="small" icon="settings-outline" variant="secondary" fullWidth={false} onPress={() => router.push('/account')} />
          </View>
        ) : (
          <View style={styles.wrap}>
            {p.friendship === 'none' ? <Button label="Add friend" size="small" icon="person-add-outline" fullWidth={false} loading={busy} onPress={() => void changeFriendship('add')} /> : null}
            {p.friendship === 'outgoing' ? <Button label="Request sent" size="small" icon="time-outline" variant="secondary" fullWidth={false} disabled onPress={() => undefined} /> : null}
            {p.friendship === 'incoming' ? (
              <>
                <Button label="Accept request" size="small" icon="checkmark" fullWidth={false} loading={busy} onPress={() => void changeFriendship('accept')} />
                <Button label="Decline" size="small" variant="secondary" fullWidth={false} disabled={busy} onPress={() => void changeFriendship('decline')} />
              </>
            ) : null}
            {p.friendship === 'friends' ? (
              <>
                <Button label="Study together" size="small" icon="people-outline" fullWidth={false} loading={writes.inviteToRoom.isPending} onPress={() => void studyTogether()} />
                <Button label="Remove friend" size="small" variant="destructive" fullWidth={false} disabled={busy} onPress={() => setConfirmUnfriend(true)} />
              </>
            ) : null}
          </View>
        )}
        <View style={styles.wrap}>
          <Button label="Share profile" size="small" icon="share-outline" variant="secondary" fullWidth={false} onPress={() => void Share.share({ message: link, url: link })} />
          {!p.is_owner ? <Button label="Report" size="small" icon="flag-outline" variant="secondary" fullWidth={false} onPress={() => { setReportError(null); setReporting(true); }} /> : null}
        </View>
      </Card>

      {p.is_owner || achievements.length ? (
        <Card>
          <SectionTitle title="Achievements" action={p.is_owner ? <Button label="Details" variant="secondary" size="small" fullWidth={false} onPress={() => router.push('/achievements')} /> : undefined} />
          {p.is_owner ? (
            <Text variant="caption" tone="muted">{achievements.filter((item) => item.unlocked).length} of {achievements.length} earned</Text>
          ) : null}
          {/* The website's achievement medallions (AchievementBadge.vue), muted with a lock until earned. */}
          <View style={styles.medals}>
            {achievements.map((item) => (
              <View key={item.key} style={styles.medal} accessible accessibilityLabel={`${item.name}, ${item.unlocked ? 'earned' : 'locked'}`}>
                <AchievementBadge name={item.key} unlocked={item.unlocked} />
                <Text variant="small" numberOfLines={2} style={{ textAlign: 'center', color: item.unlocked ? colors.achievementInk : '#7b8ea6' }}>{item.name}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {p.featured_deck ? (
        <Card padded={false}>
          <View style={{ paddingHorizontal: spacing.md, paddingTop: 12 }}><Text variant="heading" style={{ fontSize: 16.5 }}>Featured deck</Text></View>
          <ListItem leadingIcon="star-outline" title={p.featured_deck.title} subtitle={`${p.featured_deck.card_count} cards`}
            onPress={() => router.push({ pathname: '/shared/[token]', params: { token: p.featured_deck!.share_token } })} />
        </Card>
      ) : null}

      <SectionTitle title="Public Decks" />
      <TextInput label="Search decks" hideLabel value={query} onChangeText={setQuery} returnKeyType="search" placeholder="Search this profile’s decks…"
        onSubmitEditing={() => { setApplied(query); setPage(1); }} />
      <ChipRow>
        {SORTS.map((item) => <Chip key={item.value} label={item.label} selected={sort === item.value} onPress={() => { setSort(item.value); setPage(1); }} />)}
      </ChipRow>
      {decks.isPending ? <SkeletonList rows={2} label="Loading decks" /> : decks.isError ? (
        <ErrorState message={describeError(decks.error)} onRetry={() => void decks.refetch()} />
      ) : decks.data.items.length ? (
        <Card padded={false}>
          {decks.data.items.map((deck) => (
            <ListItem key={deck.share_token} leadingIcon="albums-outline" title={deck.title} subtitle={`${deck.card_count} cards`}
              onPress={() => router.push({ pathname: '/shared/[token]', params: { token: deck.share_token } })} />
          ))}
        </Card>
      ) : (
        <EmptyState title={applied ? `No public decks match “${applied}”.` : 'No public decks yet.'} />
      )}
      {decks.data && (page > 1 || decks.data.has_more) ? (
        <View style={styles.pager}>
          <Button label="Previous" variant="secondary" fullWidth={false} disabled={page === 1} onPress={() => setPage(page - 1)} />
          <Text variant="caption" tone="muted">Page {page}</Text>
          <Button label="Next" variant="secondary" fullWidth={false} disabled={!decks.data.has_more} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}

      <ConfirmDialog visible={confirmUnfriend} destructive loading={writes.unfriend.isPending} title={`Remove ${p.display_name}?`}
        message="You can send a new friend request later." confirmLabel="Remove friend"
        onConfirm={() => void changeFriendship('remove')} onCancel={() => setConfirmUnfriend(false)} />
      <BottomSheet visible={reporting} onClose={() => !writes.report.isPending && setReporting(false)} title="Report profile">
        <SelectField label="Reason" value={reason} options={REASON_OPTIONS} onChange={setReason} />
        <TextInput label="Details (optional)" value={explanation} onChangeText={setExplanation} multiline maxLength={REPORT_LIMIT}
          hint={`${explanation.length} / ${REPORT_LIMIT}`} />
        <Notice message={reportError} />
        <Button label="Send report" variant="destructive" loading={writes.report.isPending} onPress={() => void submitReport()} />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  // Website .profile-identity h1: weight 600, #537dce, wraps instead of truncating.
  name: { fontFamily: fonts.semibold, color: '#537dce', letterSpacing: -0.4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  medals: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  medal: { width: 76, alignItems: 'center', gap: 4 },
  dot: { position: 'absolute', right: 2, bottom: 2, width: 16, height: 16, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.surface },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
