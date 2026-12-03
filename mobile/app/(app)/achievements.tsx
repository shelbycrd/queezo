import { StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { AchievementBadge, Card, ErrorState, ProgressBar, ScreenContainer, SkeletonList, Text } from '../../src/components';
import { achievementProgress, sortedAchievements, useProfile } from '../../src/features/social/api';
import { colors, fonts } from '../../src/theme';

/**
 * Your achievements with progress, laid out like the website's achievement list (profiles.css .achievement-item):
 * 42px medallion, #3f5f99 title, muted description, 6px progress bar. Unlocking happens only on the server.
 */
export default function Achievements() {
  const profile = useProfile(null);
  if (profile.isPending) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={3} label="Loading achievements" /></ScreenContainer>;
  if (profile.isError) return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(profile.error)} onRetry={() => void profile.refetch()} /></ScreenContainer>;
  const items = sortedAchievements(profile.data.achievements);
  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Text variant="caption" tone="muted">{items.filter((item) => item.unlocked).length} of {items.length} earned. Friends see only the ones you have earned.</Text>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {items.map((item, index) => {
          const progress = achievementProgress(item);
          return (
            <View key={item.key} style={[styles.item, index > 0 && styles.divider]} accessible accessibilityLabel={`${item.name}, ${item.unlocked ? 'earned' : 'locked'}. ${item.description}${progress ? `. ${progress.label}` : ''}`}>
              <AchievementBadge name={item.key} unlocked={item.unlocked} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.title, !item.unlocked && { color: '#7b8ea6' }]}>{item.name}</Text>
                <Text variant="caption" tone="muted">{item.description}</Text>
                {item.unlocked_at ? <Text style={styles.meta}>Earned {new Date(item.unlocked_at).toLocaleDateString()}</Text> : null}
                {progress ? (
                  <View style={{ marginTop: 8, gap: 4 }}>
                    <ProgressBar label={`${item.name} progress`} value={progress.value} max={progress.goal} />
                    <Text style={styles.meta}>{progress.label}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  title: { fontFamily: fonts.bold, fontSize: 14.5, lineHeight: 20, color: colors.achievementInk },
  meta: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 15, color: '#7b8ea6' },
});
