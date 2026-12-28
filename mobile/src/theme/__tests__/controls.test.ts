import { colors } from '../colors';

function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

test.each([
  ['inactive segment', colors.segmentedInk, colors.segmentedBg],
  ['selected segment', colors.segmentedActive, colors.surface],
  ['unselected chip', colors.secondaryInk, colors.surface],
  ['selected chip', colors.onPrimary, colors.primaryPressed],
])('%s keeps normal text contrast', (_, ink, background) => {
  const a = luminance(ink);
  const b = luminance(background);
  expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
});
