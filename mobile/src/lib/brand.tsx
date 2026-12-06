import React, { createContext, useContext, type ReactNode } from 'react';
import { SUPABASE_URL } from './config';
import { C, G } from './theme';

/**
 * Co-branding for people who joined through a treatment center: the center's logo and two colors replace Year
 * One's in the places that carry the brand (the Today header, buttons, the tab bar, small headings). Everything
 * else stays Year One. Colors are checked for contrast, so whatever a center sends stays readable.
 */
export type Brand = {
  /** Center name, when co-branded. */
  name: string | null;
  logoUrl: string | null;
  hero: readonly [string, string, ...string[]];
  pri: readonly [string, string];
  onPri: string;
  ind: readonly [string, string];
  onInd: string;
  /** Accent for active tabs, small headings and selected controls (readable on white). */
  tint: string;
};

export const YEAR_ONE: Brand = { name: null, logoUrl: null, hero: G.hero, pri: G.coral, onPri: C.onCoral, ind: G.indigo, onInd: '#ffffff', tint: C.violet };

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbHex = (r: number[]) => '#' + r.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
const mix = (h: string, to: string, t: number) => { const a = hexRgb(h), b = hexRgb(to); return rgbHex(a.map((x, i) => x + (b[i] - x) * t)); };
const lum = (h: string) => {
  const [r, g, b] = hexRgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const valid = (h: unknown): h is string => typeof h === 'string' && /^#[0-9a-fA-F]{6}$/.test(h);

/** Darken a color until white text on it (or it on white) reaches the given contrast. */
const darkenFor = (h: string, ratio: number) => {
  let c = h;
  for (let i = 0; i < 12 && contrast(c, '#ffffff') < ratio; i++) c = mix(c, '#000000', 0.12);
  return c;
};

export const logoUrl = (path: string | null | undefined) => (path ? `${SUPABASE_URL}/storage/v1/object/public/org-logos/${path}` : null);

export function brandFrom(o: { name: string; short_name?: string; color_primary: string; color_accent: string; logo_path: string | null } | null): Brand {
  if (!o || !valid(o.color_primary) || !valid(o.color_accent)) return o ? { ...YEAR_ONE, name: o.short_name || o.name, logoUrl: logoUrl(o.logo_path) } : YEAR_ONE;
  // The hero carries white text: keep it dark enough (4.5:1) at its lightest point.
  const base = darkenFor(o.color_primary, 4.5);
  const hero = [mix(base, '#000000', 0.25), base, mix(base, o.color_accent, 0.25)] as const;
  const heroSafe = hero.map((c) => darkenFor(c, 4.5)) as unknown as Brand['hero'];
  // Primary buttons in the accent color, with whichever of dark or white text reads better.
  const acc = o.color_accent;
  const onPri = contrast(acc, '#16173a') >= contrast(acc, '#ffffff') ? '#16173a' : '#ffffff';
  const pri = [acc, mix(acc, onPri === '#ffffff' ? '#000000' : '#ffffff', 0.12)] as const;
  const ind = [base, mix(base, '#000000', 0.15)] as const;
  return { name: o.short_name || o.name, logoUrl: logoUrl(o.logo_path), hero: heroSafe, pri, onPri, ind, onInd: '#ffffff', tint: darkenFor(o.color_primary, 4.5) };
}

const Ctx = createContext<Brand>(YEAR_ONE);
export const BrandProvider = ({ brand, children }: { brand: Brand; children: ReactNode }) => <Ctx.Provider value={brand}>{children}</Ctx.Provider>;
export const useBrand = () => useContext(Ctx);
