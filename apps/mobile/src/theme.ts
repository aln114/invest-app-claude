import { useColorScheme } from 'react-native';

/** Calm palette: lots of white space, green = gain, red = loss. Original colours (no brand copied). */
const light = {
  bg: '#FFFFFF', card: '#F7F8FA', border: '#E6E8EC', text: '#14171F', muted: '#5F6673', faint: '#9AA1AD',
  gain: '#0F8A5F', loss: '#C93636', gainBg: '#E7F6EF', lossBg: '#FBEAEA', accent: '#3E5BD8', warnBg: '#FFF6E0', warnText: '#7A5300',
  stale: '#9AA1AD',
};
const dark: typeof light = {
  bg: '#0E1015', card: '#171A21', border: '#262A33', text: '#ECEEF2', muted: '#A4ABB8', faint: '#6C7380',
  gain: '#3CCB8E', loss: '#F06A6A', gainBg: '#12291F', lossBg: '#2E1616', accent: '#8EA2FF', warnBg: '#2E2510', warnText: '#F2C15C',
  stale: '#6C7380',
};
export type Theme = typeof light;
export const themes = { light, dark };
export function useTheme(): Theme { return useColorScheme() === 'dark' ? dark : light; }
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
