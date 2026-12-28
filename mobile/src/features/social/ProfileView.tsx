import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { describeError } from '../../api/errors';
import { useApi } from '../../api/hooks';
import {
  AchievementBadge, Avatar, Badge, BottomSheet, Button, Card, ConfirmDialog, DeckThumb, EmptyState, ErrorState, IconButton, ListItem, Notice,
  OptionSheet, SectionTitle, SelectField, SkeletonList, Text, TextAction, TextInput, useToast,
} from '../../components';
import { colors, fonts, radius, spacing } from '../../theme';
import { useDecks } from '../decks/api';
import { plural } from '../flashcards/logic';
import {
  REPORT_LIMIT, REPORT_REASONS, sortedAchievements, useFriends, useProfile, useProfileDecks, useSocialWrites,
  type DeckSort, type Profile, type ReportReason,
} from './api';

const SORTS: { value: DeckSort; label: string }[] = [
  { value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' }, { value: 'alphabetical', label: 'A–Z' },
];
const REASON_OPTIONS = (Object.keys(REPORT_REASONS) as ReportReason[]).map((value) => ({ value, label: REPORT_REASONS[value] }));
const PREVIEW_MEDALS = 4;

/**
 * A profile as the website's ProfileView shows it, in phone sections: header with the overlapping avatar,
 * actions, stats (your own profile), About, Achievements, featured and public decks.
 * `username` null means the signed-in user. Visitors keep every friendship action and Report.
 */
export function ProfileView({ username }: { username: string | null }) {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const largeLabels = width < 350 || fontScale > 1.2;
  const toast = useToast();
  const { api } = useApi();
  const profile = useProfile(username);
  const writes = useSocialWrites();
  const own = profile.data?.is_owner === true;
  const myDecks = useDecks();
  const myFriends = useFriends();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [sort, setSort] = useState<DeckSort>('newest');
  const [sorting, setSorting] = useState(false);
  const [page, setPage] = useState(1);
  const [allMedals, setAllMedals] = useState(false);
  const [menu, setMenu] = useState(false);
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
  const earned = achievements.filter((item) => item.unlocked).length;
  const medals = allMedals ? achievements : achievements.slice(0, PREVIEW_MEDALS);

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
  const share = () => void Share.share({ message: link, url: link });

  // One main action per relationship; the rest sit in the ⋯ menu.
  const mainAction = own ? (
    <Button label="Edit profile" size="small" icon="create-outline" onPress={() => router.push('/profile-edit')} />
  ) : p.friendship === 'none' ? (
    <Button label="Add friend" size="small" icon="person-add-outline" loading={busy} onPress={() => void changeFriendship('add')} />
  ) : p.friendship === 'outgoing' ? (
    <Button label="Request sent" size="small" icon="time-outline" variant="secondary" disabled onPress={() => undefined} />
  ) : p.friendship === 'incoming' ? (
    <Button label="Accept request" size="small" icon="checkmark" loading={busy} onPress={() => void changeFriendship('accept')} />
  ) : (
    <Button label="Study together" size="small" icon="people-outline" loading={writes.inviteToRoom.isPending} onPress={() => void studyTogether()} />
  );

  return (
    <View style={{ gap: spacing.md }}>
      <Card padded={false} style={styles.header}>
        {/* The website's profile card corner: a soft #f2f7ff circle behind the top edge. */}
        <View style={styles.banner}><View style={styles.bannerCircle} /><View style={styles.bannerCircleSmall} /></View>
        <View style={styles.headerBody}>
          <View style={styles.avatarRing}>
            <Avatar baseUrl={api.baseUrl} avatar={p.avatar} size={84} />
            {p.friendship === 'friends' && typeof p.online === 'boolean' ? (
              <View accessibilityLabel={p.online ? 'Online' : 'Offline'} style={[styles.dot, { backgroundColor: p.online ? colors.successText : colors.lineStrong }]} />
            ) : null}
          </View>
          <Text variant="title" accessibilityRole="header" style={styles.name}>{p.display_name}</Text>
          <Text variant="caption" style={styles.username}>@{p.username}</Text>
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>{mainAction}</View>
            <IconButton outlined icon="share-outline" label="Share profile" onPress={share} />
            <IconButton outlined icon="ellipsis-horizontal" label={own ? 'Settings' : 'More actions'} onPress={() => (own ? router.push('/settings-hub') : setMenu(true))} />
          </View>
        </View>
      </Card>

      {own ? (
        <View style={styles.stats}>
          <Stat label="Decks" value={myDecks.data?.length} onPress={() => router.push('/flashcards')} />
          <Stat label="Friends" value={myFriends.data?.friends.length} onPress={() => router.push('/social')} />
          <Stat label="Badges" value={earned} onPress={() => router.push('/achievements')} />
        </View>
      ) : null}

      <Card>
        <SectionTitle title="About" action={own ? <TextAction label="Edit" accessibilityLabel="Edit about" onPress={() => router.push('/profile-edit')} /> : undefined} />
        {p.bio ? <Text style={{ fontSize: 14.5 }}>{p.bio}</Text> : own ? <Text variant="caption" tone="muted">Add a short bio so friends know what you study.</Text> : null}
        {p.interest_tags.length ? <View style={styles.wrap}>{p.interest_tags.map((tag) => <Badge key={tag} label={tag} tone="info" />)}</View> : null}
        <Text variant="caption" tone="muted">Joined {new Date(p.joined_at).toLocaleDateString()}</Text>
      </Card>

      {own || achievements.length ? (
        <Card>
          <SectionTitle title={own ? `Achievements (${earned}/${achievements.length})` : 'Achievements'} action={own ? (
            <TextAction label="View all" accessibilityLabel="View all achievements" onPress={() => router.push('/achievements')} />
          ) : achievements.length > PREVIEW_MEDALS ? (
            <TextAction label={allMedals ? 'Show less' : 'View all'} onPress={() => setAllMedals(!allMedals)} />
          ) : undefined} />
          {/* The website's achievement medallions (AchievementBadge.vue), muted with a lock until earned. */}
          <View style={styles.medals}>
            {medals.map((item) => (
              <View key={item.key} style={[styles.medal, largeLabels && { width: '50%' }]} accessible accessibilityLabel={`${item.name}, ${item.unlocked ? 'earned' : 'locked'}`}>
                <AchievementBadge name={item.key} unlocked={item.unlocked} />
                <Text variant="small" style={{ textAlign: 'center', color: item.unlocked ? colors.achievementInk : colors.muted }}>{item.name}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {p.featured_deck ? (
        <Card padded={false}>
          <ListItem leading={<DeckThumb colorKey={p.featured_deck.share_token} size={36} />} title={p.featured_deck.title} subtitle={`Featured · ${plural(p.featured_deck.card_count, 'card')}`}
            onPress={() => router.push({ pathname: '/shared/[token]', params: { token: p.featured_deck!.share_token } })} />
        </Card>
      ) : null}

      <SectionTitle title="Public Decks" action={(
        <View style={styles.inline}>
          <IconButton icon={searching ? 'close' : 'search-outline'} label={searching ? 'Close deck search' : 'Search decks'}
            onPress={() => { if (searching) { setQuery(''); setApplied(''); setPage(1); } setSearching(!searching); }} />
          <IconButton icon="swap-vertical" label={`Sort decks, ${SORTS.find((item) => item.value === sort)?.label}`} onPress={() => setSorting(true)} />
        </View>
      )} />
      {searching ? (
        <TextInput label="Search decks" hideLabel value={query} onChangeText={setQuery} autoFocus returnKeyType="search" placeholder="Search this profile’s decks…"
          onSubmitEditing={() => { setApplied(query); setPage(1); }} />
      ) : null}
      {decks.isPending ? <SkeletonList rows={2} label="Loading decks" /> : decks.isError ? (
        <ErrorState message={describeError(decks.error)} onRetry={() => void decks.refetch()} />
      ) : decks.data.items.length ? (
        <Card padded={false}>
          {decks.data.items.map((deck) => (
            <ListItem key={deck.share_token} leading={<DeckThumb colorKey={deck.share_token} size={36} />} title={deck.title} subtitle={plural(deck.card_count, 'card')}
              onPress={() => router.push({ pathname: '/shared/[token]', params: { token: deck.share_token } })} />
          ))}
        </Card>
      ) : (
        <EmptyState title={applied ? `No public decks match “${applied}”.` : 'No public decks yet.'} />
      )}
      {decks.data && (page > 1 || decks.data.has_more) ? (
        <View style={styles.pager}>
          <Button label="Previous" variant="secondary" size="small" fullWidth={false} disabled={page === 1} onPress={() => setPage(page - 1)} />
          <Text variant="caption" tone="muted">Page {page}</Text>
          <Button label="Next" variant="secondary" size="small" fullWidth={false} disabled={!decks.data.has_more} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}

      <OptionSheet visible={sorting} title="Sort decks" options={SORTS} value={sort} onSelect={(value) => { setSort(value); setPage(1); setSorting(false); }} onClose={() => setSorting(false)} />
      <BottomSheet visible={menu} onClose={() => setMenu(false)} title={p.display_name}>
        {p.friendship === 'incoming' ? <Button label="Decline request" variant="secondary" disabled={busy} onPress={() => { setMenu(false); void changeFriendship('decline'); }} /> : null}
        {p.friendship === 'friends' ? <Button label="Remove friend" variant="destructive" disabled={busy} onPress={() => { setMenu(false); setConfirmUnfriend(true); }} /> : null}
        <Button label="Report profile" icon="flag-outline" variant="secondary" onPress={() => { setMenu(false); setReportError(null); setReporting(true); }} />
      </BottomSheet>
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

function Stat({ label, value, onPress }: { label: string; value: number | undefined; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ?? 'loading'}`} onPress={onPress}
      style={({ pressed }) => [styles.stat, pressed && { backgroundColor: colors.surfaceMuted }]}>
      <Text variant="heading" style={styles.statValue}>{value ?? '–'}</Text>
      <Text variant="caption" tone="muted" numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { overflow: 'hidden' },
  banner: { height: 74, backgroundColor: '#eaf2ff', overflow: 'hidden' },
  bannerCircle: { position: 'absolute', width: 190, height: 190, borderRadius: 95, backgroundColor: '#f2f7ff', right: -50, top: -110 },
  bannerCircleSmall: { position: 'absolute', width: 90, height: 90, borderRadius: 45, borderWidth: 1, borderColor: '#ffffff', left: -20, top: 20, opacity: 0.7 },
  headerBody: { alignItems: 'center', paddingHorizontal: spacing.md, paddingBottom: spacing.md, marginTop: -46, gap: 2 },
  avatarRing: { padding: 4, borderRadius: radius.pill, backgroundColor: colors.surface },
  // Website .profile-identity h1: weight 600, #537dce, wraps instead of truncating.
  name: { fontFamily: fonts.semibold, color: '#537dce', letterSpacing: -0.4, textAlign: 'center', marginTop: 4 },
  username: { color: colors.muted, textAlign: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'stretch', marginTop: 10 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.panelBorder },
  statValue: { color: colors.streak, fontSize: 19, lineHeight: 24 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  medals: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  medal: { width: '25%', paddingHorizontal: 2, alignItems: 'center', gap: 4 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dot: { position: 'absolute', right: 6, bottom: 6, width: 18, height: 18, borderRadius: radius.pill, borderWidth: 3, borderColor: colors.surface },
});
