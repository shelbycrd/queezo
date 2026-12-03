import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

/**
 * The website's own line icons (frontend/src/App.vue nav and frontend/js/icons.js): 24px viewBox,
 * 1.8 stroke, round caps. Used for the tab bar and Home shortcuts so they match the website.
 */
export type QueezoIconName = 'home' | 'flashcards' | 'gwa' | 'schedule' | 'deadlines' | 'pomodoro' | 'friends' | 'tools' | 'book';

function Glyph({ name }: { name: QueezoIconName }) {
  switch (name) {
    case 'home':
      return <Path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z" />;
    case 'flashcards':
      return (<><Rect x={6} y={6} width={15} height={15} rx={3} /><Path d="M17 3H6a3 3 0 0 0-3 3v11M10 11h7m-7 4h4" /></>);
    case 'gwa':
      return (<><Rect x={5} y={3} width={14} height={18} rx={3} /><Path d="M8 7h8m-8 5h2m4 0h2m-8 4h2m4 0h2" /></>);
    case 'schedule':
      return (<><Rect x={4} y={5} width={16} height={15} rx={3} /><Path d="M8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2" /></>);
    case 'deadlines':
      return (<><Rect x={5} y={4} width={14} height={16} rx={3} /><Path d="m8 12 3 3 5-6" /></>);
    case 'pomodoro':
      return (<><Circle cx={12} cy={13} r={8} /><Path d="M9 2h6m-3 0v3m0 4v5l3 2" /></>);
    case 'friends':
      return (<><Circle cx={9} cy={8} r={3} /><Path d="M3 21v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2" /></>);
    case 'book':
      return (<><Path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><Path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7h8" /></>);
    case 'tools':
      // Not a website icon (the website has no Tools hub); drawn in the same style.
      return (<><Rect x={4} y={4} width={7} height={7} rx={2} /><Rect x={13} y={4} width={7} height={7} rx={2} /><Rect x={4} y={13} width={7} height={7} rx={2} /><Rect x={13} y={13} width={7} height={7} rx={2} /></>);
  }
}

export function QueezoIcon({ name, size = 20, color = colors.primary, strokeWidth = 1.8 }: { name: QueezoIconName; size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Glyph name={name} />
    </Svg>
  );
}
