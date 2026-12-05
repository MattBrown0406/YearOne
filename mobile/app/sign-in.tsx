import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Check, Field, LinkBtn, Small } from '../src/components/ui';
import { privacyUrl, standardsUrl } from '../src/lib/config';
import { supabase } from '../src/lib/supabase';
import { C, F, G, shadow } from '../src/lib/theme';

export default function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('up');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [agree, setAgree] = useState(false);
  const go = async () => {
    setMsg('');
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) { setMsg('Enter your email address.'); return; }
    if (pw.length < 8) { setMsg('Use a password of at least 8 characters.'); return; }
    if (mode === 'up' && !agree) { setMsg('Please read and accept the Community Standards to create an account.'); return; }
    setBusy(true);
    try {
      if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({ email: e, password: pw, options: { data: { accepted_community_standards_at: new Date().toISOString() } } });
        if (error) throw error;
        if (!data.session) setMsg('Check your email to confirm your account, then sign in here.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: e, password: pw });
        if (error) throw error;
      }
    } catch (err) {
      const m = err instanceof Error ? err.message : '';
      setMsg(/banned/i.test(m) ? 'This account is suspended for violation of community guidelines. Please log in again tomorrow to reinstate your account. A second violation will result in account deletion.' : /invalid login/i.test(m) ? "That email and password don't match." : /already registered/i.test(m) ? 'You already have an account. Sign in instead.' : m || 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.field }}>
      <StatusBar style="light" />
      <LinearGradient colors={G.signIn} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={{ position: 'absolute', width: 340, height: 340, borderRadius: 170, right: -120, top: -100, backgroundColor: 'rgba(255,106,77,.28)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', width: 280, height: 280, borderRadius: 140, left: -120, bottom: -60, backgroundColor: 'rgba(255,207,90,.16)' }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 22, flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center' }}>
            <Image source={require('../assets/icon.png')} style={{ width: 96, height: 96, borderRadius: 24, marginBottom: 16, borderWidth: 2, borderColor: 'rgba(255,255,255,.25)' }} accessibilityIgnoresInvertColors />
            <Text style={{ fontFamily: F.heavy, fontSize: 40, color: '#fff', letterSpacing: -1 }} accessibilityRole="header">Year One</Text>
            <Text style={{ fontFamily: F.regular, fontSize: 17, lineHeight: 25, color: C.heroSub, marginTop: 6 }}>
              One brick a day, built toward a year of continuous sobriety. Your app, your data, your pace.
            </Text>
            <View style={{ backgroundColor: C.paper, borderRadius: 26, padding: 20, marginTop: 24, ...shadow }}>
              <Text style={{ fontFamily: F.bold, fontSize: 20, color: C.ink }}>{mode === 'up' ? 'Create your account' : 'Welcome back'}</Text>
              <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" testID="email" />
              <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry autoComplete={mode === 'up' ? 'new-password' : 'current-password'} testID="password" onSubmitEditing={go} />
              {mode === 'up' ? (
                <View style={{ marginTop: 8 }}>
                  <Check label="I've read and agree to the Community Standards" value={agree} onChange={setAgree} testID="agree" />
                  <Pressable accessibilityRole="link" onPress={() => Linking.openURL(standardsUrl()).catch(() => {})} style={{ minHeight: 32, justifyContent: 'center' }}>
                    <Text style={{ fontFamily: F.semibold, color: C.coralInk, textDecorationLine: 'underline', fontSize: 15 }}>Read the Community Standards</Text>
                  </Pressable>
                </View>
              ) : null}
              {msg ? <Small style={{ marginTop: 10, color: C.coralInk }} muted={false} testID="auth-msg">{msg}</Small> : null}
              <Btn kind="pri" label={busy ? 'One moment…' : mode === 'up' ? 'Create account' : 'Sign in'} disabled={busy || (mode === 'up' && !agree)} onPress={go} testID="auth-go" />
              <LinkBtn label={mode === 'up' ? 'I already have an account' : 'I need an account'} onPress={() => { setMode(mode === 'up' ? 'in' : 'up'); setMsg(''); }} testID="auth-switch" />
              <LinkBtn label="Privacy policy" onPress={() => Linking.openURL(privacyUrl()).catch(() => {})} />
            </View>
            <Text style={{ fontFamily: F.regular, fontSize: 14, color: C.heroSub, marginTop: 18 }}>
              In crisis? Call or text 988, any time. In danger right now: 911.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
