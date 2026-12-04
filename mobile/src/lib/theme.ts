import { Platform } from 'react-native';

export const C = {
  field: '#23265c',
  paper: '#ffffff',
  ink: '#17183d',
  soft: '#575a7e',
  mist: '#f2f1fa',
  line: '#e0dff0',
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
};

export const F = {
  regular: 'PlusJakartaSans_400Regular',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  heavy: 'PlusJakartaSans_800ExtraBold',
  quote: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }) as string,
};

export const TIER: Record<'s' | 'm' | 'b', [string, string]> = { s: ['Short', C.sky], m: ['Longer', C.coral], b: ['Rare', C.bronze] };
