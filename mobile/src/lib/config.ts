import { Platform } from 'react-native';

// Public values: the project URL and publishable key are meant to ship in the app. Row-level security protects the data.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://akrfdndkswugtncxvbfp.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_tC3ieylX4eQfuGsdBRjcFw_rom-iz_v';

/** The public site. The contributor recorder page (recorder/index.html) is served at /r/. */
export const SITE_URL = 'https://www.yearoneapp.com';

/** The Community Standards page (on the web build, this site's own copy). */
export function standardsUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && /^https?:/.test(window.location.origin)) return `${window.location.origin}/community-standards/`;
  return `${SITE_URL}/community-standards/`;
}

/** The privacy policy (Apple requires a link to it inside the app). */
export function privacyUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && /^https?:/.test(window.location.origin)) return `${window.location.origin}/privacy/`;
  return `${SITE_URL}/privacy/`;
}

export const SUPPORT_EMAIL = 'support@yearoneapp.com';

/**
 * Where invite links point. On the web build it is this site's own /r/ page (so previews and staging work);
 * in the phone app it is yearoneapp.com/r/.
 */
export function recorderUrl(): string {
  const env = process.env.EXPO_PUBLIC_RECORDER_URL;
  if (env) return env;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && /^https?:/.test(window.location.origin)) return `${window.location.origin}/r/`;
  return `${SITE_URL}/r/`;
}
