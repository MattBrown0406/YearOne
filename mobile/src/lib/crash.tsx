import Constants from 'expo-constants';
import React, { Component, type ReactNode } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { supabase } from './supabase';

/**
 * Error reports, without personal data. When the app hits an error, it sends a scrubbed one-line message, the code
 * location (stack), the app version and the platform to our own server, grouped by a fingerprint. Never an account
 * id, never anything a person typed: emails, phone numbers, long numbers, ids, tokens and quoted text are removed
 * before anything leaves the phone. At most 10 reports a session, each kind of error once.
 */
export function scrub(s: string, max: number): string {
  return String(s || '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[number]')
    .replace(/"[^"]{3,}"|'[^']{3,}'|“[^”]{3,}”/g, '"…"')
    .replace(/\b[0-9a-f]{20,}\b/gi, '[hex]')
    .slice(0, max);
}

/** A short, stable fingerprint (two 32-bit FNV hashes, 16 hex characters). */
export function fingerprint(s: string): string {
  const fnv = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(16).padStart(8, '0');
  };
  return fnv(2166136261) + fnv(374761393);
}

const seen = new Set<string>();
let sent = 0;

export function reportError(e: unknown, kind: 'js' | 'promise' | 'render' = 'js') {
  try {
    const err = e instanceof Error ? e : new Error(String(e));
    const message = scrub(`${err.name}: ${err.message}`, 300);
    // Keep only code locations from the stack: file names and line numbers, not values.
    const stack = scrub(String(err.stack || '').split('\n').slice(0, 25).map((l) => l.replace(/\(.*?([^/\\]+:\d+:\d+)\)/, '($1)').trim()).join('\n'), 4000);
    const fp = fingerprint(`${kind}|${message.replace(/\d+/g, 'n')}|${stack.split('\n').slice(0, 3).join('|')}`);
    if (seen.has(fp) || sent >= 10) return;
    seen.add(fp);
    sent++;
    const version = Constants.expoConfig?.version ?? '';
    const build = Constants.expoConfig?.ios?.buildNumber ?? '';
    supabase.rpc('report_crash', { p: { fingerprint: fp, kind, message, stack, platform: Platform.OS, app_version: build ? `${version} (${build})` : version } }).then(() => {}, () => {});
  } catch {
    // never let reporting cause a second error
  }
}

let installed = false;
export function installCrashReporting() {
  if (installed) return;
  installed = true;
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void };
    addEventListener?: (t: string, h: (ev: { error?: unknown; reason?: unknown }) => void) => void;
  };
  if (g.ErrorUtils) {
    const prev = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((e, fatal) => { reportError(e, 'js'); prev(e, fatal); });
  }
  if (Platform.OS === 'web' && typeof g.addEventListener === 'function') {
    g.addEventListener('error', (ev) => reportError(ev.error ?? ev, 'js'));
    g.addEventListener('unhandledrejection', (ev) => reportError(ev.reason, 'promise'));
  }
}

/** If a screen fails to draw: a calm fallback that still shows 988 and 911, and a way back. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { reportError(error, 'render'); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: '#f6f5fd' }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: '#1b1a3a', textAlign: 'center' }}>Something went wrong on our side.</Text>
        <Text style={{ fontSize: 16, color: '#4a4966', textAlign: 'center', marginTop: 10 }}>Your days and everything you've built are safe. We've been told about the problem.</Text>
        <Pressable accessibilityRole="button" onPress={() => this.setState({ failed: false })} style={{ marginTop: 20, backgroundColor: '#3438a8', borderRadius: 999, paddingVertical: 14, paddingHorizontal: 28 }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Try again</Text>
        </Pressable>
        <Text style={{ fontSize: 15, color: '#1b1a3a', textAlign: 'center', marginTop: 24 }}>In crisis? Call or text 988. In danger right now: 911.</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <Pressable accessibilityRole="button" onPress={() => Linking.openURL('tel:988').catch(() => {})} style={{ borderWidth: 1.5, borderColor: '#3438a8', borderRadius: 999, paddingVertical: 10, paddingHorizontal: 18 }}><Text style={{ color: '#3438a8', fontWeight: '700' }}>Call 988</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => Linking.openURL('tel:911').catch(() => {})} style={{ borderWidth: 1.5, borderColor: '#3438a8', borderRadius: 999, paddingVertical: 10, paddingHorizontal: 18 }}><Text style={{ color: '#3438a8', fontWeight: '700' }}>Call 911</Text></Pressable>
        </View>
      </View>
    );
  }
}
