import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

/** Port of the website's AchievementBadge.vue medallion and its profiles.css colors. Decorative: the row text names it. */
const palettes = {
  deck_master: { ring: '#9fc0ef', face: '#edf4ff', ink: '#4f7fca', accent: '#f3c35f' },
  studious: { ring: '#a9d8cf', face: '#effaf7', ink: '#3f8f82', accent: '#f0b660' },
  hoster: { ring: '#c3b5ec', face: '#f5f1ff', ink: '#6b58b8', accent: '#f2bf62' },
  default: { ring: '#a9c4ea', face: '#eef5ff', ink: '#5b86c9', accent: '#f2c46d' },
  locked: { ring: '#dbe3ee', face: '#f6f8fb', ink: '#a5b2c4', accent: '#cfd8e4' },
} as const;

export function AchievementBadge({ name, unlocked, size = 42 }: { name: string; unlocked: boolean; size?: number }) {
  const p = unlocked ? (palettes[name as keyof typeof palettes] ?? palettes.default) : palettes.locked;
  const glyph = { stroke: p.ink, strokeWidth: 1.8 };
  return (
    <View style={{ width: size, height: size }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 48 48" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <Circle cx={24} cy={24} r={21} fill={p.ring} />
        <Circle cx={24} cy={24} r={17} fill={p.face} />
        {name === 'deck_master' ? (
          <G {...glyph}>
            <Rect x={14} y={15} width={15} height={19} rx={3} transform="rotate(-10 21 24)" />
            <Rect x={19} y={14} width={15} height={19} rx={3} />
            <Path d="m26.5 19 1.4 2.9 3.1.4-2.3 2.1.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.1 3.1-.4z" fill={p.accent} stroke="none" />
          </G>
        ) : name === 'studious' ? (
          <G {...glyph}>
            <Path d="M13 17.5c3.8-1.4 7.5-.9 11 1.5 3.5-2.4 7.2-2.9 11-1.5V32c-3.8-1.4-7.5-.9-11 1.5-3.5-2.4-7.2-2.9-11-1.5z" />
            <Path d="M24 19v14.5" />
            <Path d="M28 12.5v-2m5 4 1.4-1.4M19.5 12.5v-2" stroke={p.accent} />
          </G>
        ) : name === 'hoster' ? (
          <G {...glyph}>
            <Circle cx={24} cy={21} r={4} />
            <Path d="M16.5 33c.8-4 3.8-6.5 7.5-6.5s6.7 2.5 7.5 6.5" />
            <Circle cx={15} cy={23.5} r={2.6} />
            <Circle cx={33} cy={23.5} r={2.6} />
            <Path d="m20 13.5 2 2.2 2-3.2 2 3.2 2-2.2-.8 4h-6.4z" fill={p.accent} stroke="none" />
          </G>
        ) : (
          <G {...glyph}><Path d="m24 15 2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" /></G>
        )}
      </Svg>
      {!unlocked ? (
        <View style={styles.lock}>
          <Svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke="#8d9bb0" strokeWidth={1.6}>
            <Rect x={3.5} y={7} width={9} height={6.5} rx={1.5} />
            <Path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lock: {
    position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10,
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#dbe3ee', alignItems: 'center', justifyContent: 'center',
  },
});
