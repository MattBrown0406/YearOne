import { Platform } from 'react-native';

export const C = {
  field: '#23265c',
  paper: '#ffffff',
  /** Screen background: a soft lavender, so white cards lift off it. */
  bg: '#f6f5ff',
  ink: '#16173a',
  soft: '#575a7e',
  mist: '#efedfc',
  line: '#e3e1f4',
  glass: '#e3e8ff',
  coral: '#ff6a4d',
  coralInk: '#c8401f',
  coralSoft: '#ffc3b7', // coral at 42% on paper: a checked-in brick
  coralTint: '#ffede9',
  bronze: '#8f5716',
  bronzeTint: '#f4eee8',
  sky: '#aebdff',
  indigo: '#2a2d72',
  heroSub: '#d4d6ff',
  onCoral: '#1b0c06',
  stone: '#f5f5f8',
  stoneLine: '#e9e9ef',
  violet: '#6b3fd6',
  violetTint: '#efe9ff',
  mint: '#12a37f',
  mintTint: '#e3f8f1',
  gold: '#f5b83d',
  goldTint: '#fff5df',
  blue: '#3d6dff',
  blueTint: '#e8eeff',
};

/** Gradients (top-left to bottom-right). */
export const G = {
  hero: ['#2b2f93', '#5b37c9', '#8a3fd8'] as const,
  coral: ['#ff6a4d', '#ff8a3d'] as const,
  indigo: ['#3438a8', '#6b3fd6'] as const,
  gold: ['#ffcf5a', '#f59e2b'] as const,
  signIn: ['#1f2266', '#3b2f99', '#6a3fd6'] as const,
};

/** A soft, lifted shadow that works on iOS, Android and the web. */
export const shadow = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(35,38,92,.06), 0 8px 24px rgba(35,38,92,.08)' },
  ios: { shadowColor: '#23265c', shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  default: { elevation: 3 },
}) as object;

export const F = {
  regular: 'PlusJakartaSans_400Regular',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
  quote: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }) as string,
};

export const TIER: Record<'s' | 'm' | 'b', [string, string]> = { s: ['Short', C.sky], m: ['Longer', C.coral], b: ['Rare', C.bronze] };
