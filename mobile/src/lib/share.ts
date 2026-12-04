import { Platform, Share } from 'react-native';

/**
 * Share text. On the web, browsers without a share sheet get the text copied instead.
 * Resolves to how it went, so the caller can say so.
 */
export async function shareText(message: string): Promise<'shared' | 'copied' | 'failed'> {
  if (Platform.OS !== 'web') {
    try { await Share.share({ message }); return 'shared'; } catch { return 'failed'; }
  }
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav && 'share' in nav) {
    try { await nav.share({ text: message }); return 'shared'; } catch { /* cancelled or blocked: copy instead */ }
  }
  try { await nav?.clipboard?.writeText(message); return 'copied'; } catch { return 'failed'; }
}

/** Save a file. On the web it downloads; on a phone it opens the share sheet with the contents. */
export async function saveFile(name: string, contents: string): Promise<'saved' | 'shared' | 'failed'> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    try {
      const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'saved';
    } catch { return 'failed'; }
  }
  try { await Share.share({ message: contents, title: name }); return 'shared'; } catch { return 'failed'; }
}
