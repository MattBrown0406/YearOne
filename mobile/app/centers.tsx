import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { B, Btn, Card, Check, Choice, Field, H1, H2, H3, Small, T } from '../src/components/ui';
import { BrandProvider, brandFrom, contrast, logoUrl } from '../src/lib/brand';
import { useApp } from '../src/lib/store';
import { supabase } from '../src/lib/supabase';
import { C, F } from '../src/lib/theme';

/** Treatment centers (admins only): each center's name, logo and colors, its programs, enrollment codes and staff. */
type Org = {
  id: string; name: string; short_name: string; color_primary: string; color_accent: string; logo_path: string | null; active: boolean; members: number;
  programs: { id: string; name: string; codes: { code: string; active: boolean }[] }[];
  staff: { user_id: string; email: string; role: string }[];
};

async function admin<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin', { body: { action, ...params } });
  if (error) {
    let msg = 'Something went wrong.';
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
    throw new Error(msg);
  }
  return data as T;
}

/** On the web: choose a PNG, JPEG or WebP under 1 MB. */
function pickLogo(): Promise<{ data: string; mime: string } | { error: string } | null> {
  return new Promise((resolve) => {
    if (Platform.OS !== 'web') { resolve({ error: 'Upload logos from the web admin (yearoneapp.com/app/centers).' }); return; }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) { resolve(null); return; }
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) { resolve({ error: 'Use a PNG, JPEG or WebP image.' }); return; }
      if (f.size > 1024 * 1024) { resolve({ error: 'The logo must be under 1 MB.' }); return; }
      const r = new FileReader();
      r.onload = () => resolve({ data: String(r.result), mime: f.type });
      r.onerror = () => resolve({ error: "Couldn't read that file." });
      r.readAsDataURL(f);
    };
    input.click();
  });
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function Preview({ o }: { o: { name: string; short_name: string; color_primary: string; color_accent: string; logo_path: string | null } }) {
  const brand = brandFrom(HEX.test(o.color_primary) && HEX.test(o.color_accent) ? o : null);
  const lowAccent = HEX.test(o.color_accent) && Math.max(contrast(o.color_accent, '#ffffff'), contrast(o.color_accent, '#16173a')) < 4.5;
  return (
    <BrandProvider brand={brand}>
      <View style={st.preview} testID="center-preview">
        <LinearGradient colors={brand.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {brand.logoUrl ? <Image source={{ uri: brand.logoUrl }} style={{ width: 26, height: 26, borderRadius: 6, backgroundColor: '#fff' }} resizeMode="contain" /> : null}
          <Text style={{ fontFamily: F.bold, color: '#fff', fontSize: 13 }}>{o.short_name || o.name || 'Center'} alumni</Text>
        </View>
        <Text style={{ fontFamily: F.heavy, color: '#fff', fontSize: 40, marginTop: 6 }}>42</Text>
        <Text style={{ fontFamily: F.semibold, color: '#fff' }}>days sober</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn kind="pri" label="Sober today" style={{ flex: 1 }} />
        <Btn kind="ind" label="Call Dave" style={{ flex: 1 }} />
      </View>
      {lowAccent ? <Small muted={false} style={{ color: C.coralInk, marginTop: 6 }}>This accent is hard to read text on; buttons will use the closest readable text color.</Small> : null}
      <Small style={{ marginTop: 4 }}>Colors are adjusted automatically where needed so white text stays readable.</Small>
    </BrandProvider>
  );
}

function CenterEditor({ o, reload, toast }: { o: Org | null; reload: () => Promise<void>; toast: (m: string) => void }) {
  const [f, setF] = useState({ name: o?.name ?? '', short_name: o?.short_name ?? '', color_primary: o?.color_primary ?? '#0b5394', color_accent: o?.color_accent ?? '#f1c232', active: o?.active ?? true });
  const [busy, setBusy] = useState(false);
  const [program, setProgram] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'viewer' | 'manager'>('viewer');
  const [temp, setTemp] = useState<{ email: string; pw: string } | null>(null);
  const [del, setDel] = useState('');
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await fn(); if (done) toast(done); await reload(); } catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  };
  return (
    <Card testID="center-editor">
      <H3>{o ? o.name : 'Add a treatment center'}</H3>
      <Field label="Center name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} maxLength={80} testID="c-name" />
      <Field label="Short name (shown in the app, optional)" value={f.short_name} onChangeText={(v) => setF({ ...f, short_name: v })} maxLength={30} testID="c-short" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Main color (hex)" value={f.color_primary} onChangeText={(v) => setF({ ...f, color_primary: v.trim() })} maxLength={7} autoCapitalize="none" testID="c-primary" />
          <View style={[st.swatch, { backgroundColor: HEX.test(f.color_primary) ? f.color_primary : C.line }]} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Accent color (hex)" value={f.color_accent} onChangeText={(v) => setF({ ...f, color_accent: v.trim() })} maxLength={7} autoCapitalize="none" testID="c-accent" />
          <View style={[st.swatch, { backgroundColor: HEX.test(f.color_accent) ? f.color_accent : C.line }]} />
        </View>
      </View>
      <Small style={{ marginTop: 6 }}>How it looks in the app:</Small>
      <Preview o={{ ...f, logo_path: o?.logo_path ?? null }} />
      {o ? <Check label="Active (codes work and staff can sign in to reports)" value={f.active} onChange={(v) => setF({ ...f, active: v })} /> : null}
      <Btn kind="ind" label={o ? 'Save center' : 'Create center'} disabled={busy} testID="c-save" onPress={() => {
        if (!HEX.test(f.color_primary) || !HEX.test(f.color_accent)) { toast('Colors need to look like #0b5394.'); return; }
        run(() => admin('org_save', { id: o?.id, ...f }), o ? 'Saved.' : 'Center created. Now add its logo, programs and staff.');
      }} />

      {o ? (
        <>
          <H3 style={{ marginTop: 16 }}>Logo</H3>
          {o.logo_path ? <Image source={{ uri: logoUrl(o.logo_path)! }} style={{ width: 96, height: 96, borderRadius: 14, backgroundColor: '#fff', marginTop: 6 }} resizeMode="contain" /> : <Small>No logo yet. A square PNG on a white or clear background works best.</Small>}
          <Btn kind="ghost" mini label={o.logo_path ? 'Replace logo' : 'Upload logo'} style={{ marginTop: 8, alignSelf: 'flex-start' }} disabled={busy} onPress={async () => {
            const picked = await pickLogo();
            if (!picked) return;
            if ('error' in picked) { toast(picked.error); return; }
            run(() => admin('org_logo', { org_id: o.id, data: picked.data, mime: picked.mime }), 'Logo updated.');
          }} />

          <H3 style={{ marginTop: 16 }}>Programs and codes</H3>
          {o.programs.map((p) => (
            <View key={p.id} style={st.li}>
              <B>{p.name}</B>
              {p.codes.map((c) => (
                <View key={c.code} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
                  <Text style={[st.code, !c.active && { color: C.soft, textDecorationLine: 'line-through' }]} selectable>{c.code}</Text>
                  <Btn kind="ghost" mini label={c.active ? 'Turn off' : 'Turn on'} onPress={() => run(() => admin('code_set', { code: c.code, active: !c.active }))} />
                </View>
              ))}
              <Btn kind="ghost" mini label="New code" style={{ marginTop: 6, alignSelf: 'flex-start' }} disabled={busy} testID="c-newcode" onPress={() => run(() => admin('code_create', { org_id: o.id, program_id: p.id }), 'New code made.')} />
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Field label="Add a program" placeholder="Residential, Intensive outpatient…" value={program} onChangeText={setProgram} maxLength={60} testID="c-program" /></View>
            <Btn kind="ghost" mini label="Add" disabled={busy || program.trim().length < 2} testID="c-program-add" onPress={() => run(async () => { await admin('program_add', { org_id: o.id, name: program }); setProgram(''); }, 'Program added.')} />
          </View>

          <H3 style={{ marginTop: 16 }}>Staff who can see reports</H3>
          {o.staff.map((x) => (
            <View key={x.user_id} style={[st.li, { flexDirection: 'row', alignItems: 'center' }]}>
              <View style={{ flex: 1 }}><B>{x.email}</B><Small>{x.role}</Small></View>
              <Btn kind="ghost" mini label="Remove" onPress={() => run(() => admin('staff_remove', { org_id: o.id, user_id: x.user_id }), 'Removed.')} />
            </View>
          ))}
          <Field label="Work email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" testID="c-staff-email" />
          <Choice options={[['viewer', 'Can view reports'], ['manager', 'Manager: also sends messages to alumni']]} value={role} onChange={setRole} />
          <Btn kind="ghost" mini label="Add staff member" style={{ marginTop: 8, alignSelf: 'flex-start' }} disabled={busy} testID="c-staff-add" onPress={() => run(async () => {
            const r = await admin<{ temp_password: string | null }>('staff_add', { org_id: o.id, email, role });
            if (r.temp_password) setTemp({ email: email.trim().toLowerCase(), pw: r.temp_password });
            setEmail('');
          }, 'Staff member added.')} />
          {temp ? (
            <Card style={{ borderWidth: 2, borderColor: C.gold }} testID="c-temp">
              <B>New account for {temp.email}</B>
              <Small>Temporary password (shown once): give it to them privately. They sign in at yearoneapp.com/app/partners and change it there.</Small>
              <Text style={st.code} selectable testID="c-temp-pw">{temp.pw}</Text>
              <Btn kind="ghost" mini label="Done" style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => setTemp(null)} />
            </Card>
          ) : null}
          <Small style={{ marginTop: 10 }}>{o.members} alumni enrolled now.</Small>
          <H3 style={{ marginTop: 16 }}>Delete this center</H3>
          <Small>Removes its logo, programs, codes and staff access, and deletes every summary its alumni shared. Their own Year One accounts are untouched. To pause instead, untick Active.</Small>
          <Field label={`Type ${o.name} to confirm`} value={del} onChangeText={setDel} testID="c-del" />
          <Btn kind="ghost" mini label="Delete center" style={{ marginTop: 8, alignSelf: 'flex-start' }} disabled={busy || del.trim() !== o.name} testID="c-del-go"
            onPress={() => run(() => admin('org_delete', { org_id: o.id }), 'Center deleted.')} />
        </>
      ) : null}
    </Card>
  );
}

export default function Centers() {
  const { session, authReady, toast } = useApp();
  const router = useRouter();
  const [role, setRole] = useState<string | null>(null);
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const r = await admin<{ orgs: Org[] }>('orgs');
    setOrgs(r.orgs);
  }, []);
  useEffect(() => {
    if (!session) return;
    admin<{ role: string }>('whoami').then((r) => { setRole(r.role); if (r.role === 'admin') reload().catch((e) => toast(e.message)); }, () => setRole('member'));
  }, [session, reload, toast]);
  const sorted = useMemo(() => (orgs ? [...orgs].sort((a, b) => a.name.localeCompare(b.name)) : null), [orgs]);
  if (!authReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 60, maxWidth: 820, width: '100%', alignSelf: 'center' }} testID="centers">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <H1>Treatment centers</H1>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn kind="ghost" mini label="Admin portal" onPress={() => router.replace('/admin')} />
            <Btn kind="ghost" mini label="Partner reports" onPress={() => router.push('/partners')} />
          </View>
        </View>
        {role === null ? <Small>Loading…</Small> : role !== 'admin' ? <Card><Small>Only admins can manage treatment centers.</Small></Card> : (
          <>
            <Small>Set up each center during onboarding: its name, logo and colors (members who join with its code see them in the app), its programs and codes, and the staff who can see reports.</Small>
            {open === 'new' ? <CenterEditor o={null} reload={async () => { await reload(); setOpen(null); }} toast={toast} /> : <Btn kind="pri" label="Add a treatment center" onPress={() => setOpen('new')} testID="c-add" />}
            {sorted?.map((o) => (
              open === o.id ? <CenterEditor key={o.id} o={o} reload={reload} toast={toast} /> : (
                <Card key={o.id}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    {o.logo_path ? <Image source={{ uri: logoUrl(o.logo_path)! }} style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: '#fff' }} resizeMode="contain" /> : <View style={[st.swatch, { width: 40, height: 40, backgroundColor: o.color_primary }]} />}
                    <View style={{ flex: 1 }}>
                      <B>{o.name}{o.active ? '' : ' (inactive)'}</B>
                      <Small>{o.programs.length} program{o.programs.length === 1 ? '' : 's'} · {o.members} enrolled · {o.staff.length} staff</Small>
                    </View>
                    <Btn kind="ghost" mini label="Open" onPress={() => setOpen(o.id)} testID="c-open" />
                  </View>
                </Card>
              )
            ))}
            {sorted && !sorted.length ? <T style={{ marginTop: 10 }}>No centers yet.</T> : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  preview: { borderRadius: 20, overflow: 'hidden', padding: 16, marginTop: 8, marginBottom: 8 },
  swatch: { height: 14, borderRadius: 6, marginTop: 6, borderWidth: 1, borderColor: C.line },
  li: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  code: { fontFamily: F.heavy, fontSize: 18, letterSpacing: 2, color: C.ink },
});
