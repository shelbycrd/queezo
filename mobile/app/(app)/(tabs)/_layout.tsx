import { Tabs } from 'expo-router/js-tabs';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApi } from '../../../src/api/hooks';
import { useUser } from '../../../src/auth/AuthProvider';
import { Avatar, QueezoIcon, type QueezoIconName } from '../../../src/components';
import { useSocial } from '../../../src/features/social/SocialProvider';
import { colors, fittedLabelSize, fonts } from '../../../src/theme';

const TABS: { name: string; title: string; icon: QueezoIconName | 'avatar' }[] = [
  { name: 'index', title: 'Home', icon: 'home' },
  { name: 'flashcards', title: 'Decks', icon: 'flashcards' },
  { name: 'tools', title: 'Tools', icon: 'tools' },
  { name: 'social', title: 'Social', icon: 'friends' },
  { name: 'profile', title: 'Profile', icon: 'avatar' },
];

/**
 * Permanent bottom navigation styled like the website's phone nav (cloud-theme.css, max-width 760px):
 * rounded 17px items, .63rem bold labels, 19px line icons, and a filled #4c73c4 active item.
 * Profile shows the user's avatar, as the website's "My Profile" link does.
 * Social shows a badge for room invitations and friend requests.
 */
export default function TabsLayout() {
  const { overview, incomingRequests } = useSocial();
  const user = useUser();
  const { api } = useApi();
  const socialBadge = (overview?.invites.length ?? 0) + incomingRequests;
  // The website's nav items are 54px tall; the bar is sized for them plus the home-indicator inset.
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  // Labels follow the system text size up to 1.3x (applied here, so the library does not scale past what fits).
  const labelSize = fittedLabelSize((window.width - insets.left - insets.right - 12) / 5 - 15, window.fontScale) * Math.min(Math.max(window.fontScale, 1), 1.3);
  const barStyle = [styles.bar, { paddingLeft: insets.left + 6, paddingRight: insets.right + 6, height: 70 + insets.bottom, paddingBottom: insets.bottom + 5 }];
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.onPrimary,
        tabBarInactiveTintColor: '#5d6d87',
        tabBarActiveBackgroundColor: colors.primary,
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: labelSize, lineHeight: Math.ceil(labelSize * 1.3) },
        tabBarAllowFontScaling: false,
        tabBarItemStyle: styles.item,
        tabBarStyle: barStyle,
        tabBarBadgeStyle: styles.badge,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            // Every tab draws its own compact page header (PageHeader) with its actions.
            headerShown: false,
            tabBarAccessibilityLabel: tab.name === 'social' && socialBadge ? `${tab.title}, ${socialBadge} waiting` : tab.title,
            tabBarBadge: tab.name === 'social' && socialBadge ? socialBadge : undefined,
            tabBarIcon: ({ focused, color }) => {
              const tint = typeof color === 'string' ? color : colors.primary;
              if (tab.icon === 'avatar') {
                return (
                  <View style={[styles.avatarRing, focused && { borderColor: colors.onPrimary }]}>
                    <Avatar baseUrl={api.baseUrl} avatar={user?.avatar} size={20} />
                  </View>
                );
              }
              return <QueezoIcon name={tab.icon} size={19} color={tint} strokeWidth={focused ? 2 : 1.8} />;
            },
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderTopColor: '#e2ebfb', paddingTop: 6 },
  item: { borderRadius: 17, marginHorizontal: 2.5, paddingTop: 4, paddingBottom: 4, gap: 2 },
  badge: { backgroundColor: colors.dangerText, fontFamily: fonts.bold, fontSize: 10 },
  avatarRing: { borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
});
