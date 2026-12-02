import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

/** The Queezo cloud mascot, copied from frontend/public/assets/queezo-cloud.svg. */
export function Logo({ size = 96 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160" fill="none" accessibilityLabel="Queezo" accessibilityRole="image">
      <Circle cx={80} cy={80} r={78} fill="#E1EDFF" />
      <Path d="M42 110c-16 0-25-11-25-24 0-12 9-22 20-24 1-19 15-32 33-32 14 0 24 7 30 18 3-1 6-2 10-2 15 0 27 12 27 27 10 2 17 10 17 20 0 11-9 20-22 20H42Z" fill="#fff" />
      <Circle cx={64} cy={77} r={4} fill="#5B6D91" />
      <Circle cx={99} cy={77} r={4} fill="#5B6D91" />
      <Ellipse cx={53} cy={88} rx={7} ry={5} fill="#DEEDFF" />
      <Ellipse cx={111} cy={88} rx={7} ry={5} fill="#DEEDFF" />
      <Path d="M74 88c4 5 10 5 14 0" stroke="#5B6D91" strokeWidth={4} strokeLinecap="round" />
      <Path d="M55 114c10-3 18-1 26 4 8-5 16-7 26-4v20c-10-3-18-1-26 4-8-5-16-7-26-4v-20Z" fill="#A9CAFF" stroke="#6D96D7" strokeWidth={3} strokeLinejoin="round" />
      <Path d="M81 118v20" stroke="#6D96D7" strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}
