import React, { useState } from 'react';
import { View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Field, H3, Small } from '../components/ui';
import { dial } from '../lib/actions';
import { useOrg } from '../lib/org';
import { useLoaded } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C } from '../lib/theme';
import { CrisisCard } from './Support';

/**
 * "Reach my program", in Support, for people who joined a treatment program. Its support line works for everyone
 * (anonymous or not). A message to the alumni team needs the person to share their name; it's marked as asking for
 * support soon, shows first in the team's inbox, and notifies managers who have the app. 988 and 911 always come first.
 */
export function ReachProgramCard() {
  const { openSheet } = useLoaded();
  const { org } = useOrg();
  if (!org) return null;
  const name = org.short_name || org.name;
  return (
    <Card testID="reach-card">
      <H3>Reach {name}</H3>
      <Small>Your program's team, during their hours. For a crisis, 988 or 911 is faster.</Small>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {org.support_phone ? <Btn kind="ind" mini label={`Call ${name}`} style={{ marginTop: 8 }} onPress={() => dial(org.support_phone.replace(/[^\d+]/g, ''))} testID="reach-call" /> : null}
        <Btn kind={org.support_phone ? 'ghost' : 'ind'} mini label="Send a message" style={{ marginTop: 8 }} onPress={() => openSheet(<ReachProgramSheet />)} testID="reach-open" />
      </View>
      {org.support_hours ? <Small style={{ marginTop: 6 }}>{org.support_hours}</Small> : null}
    </Card>
  );
}

export function ReachProgramSheet() {
  const { toast, closeSheet } = useLoaded();
  const { org, setIdentified } = useOrg();
  const [msg, setMsg] = useState("I'm having a hard time and would like to talk to someone from the team.");
  const [busy, setBusy] = useState(false);
  if (!org) return null;
  const name = org.short_name || org.name;
  const send = async () => {
    if (!msg.trim()) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('alumni_message', { p_body: msg.trim(), p_urgent: true });
    if (error) { setBusy(false); toast(/daily limit/.test(error.message) ? "That's the limit for today. Please call instead." : "Couldn't send. Check your connection, or call."); return; }
    await supabase.functions.invoke('reach-program', { body: { id: data } }).catch(() => {});
    setBusy(false);
    closeSheet();
    toast(`Sent. ${name}'s team will see it first in their inbox. Replies arrive in your alumni community.`);
  };
  return (
    <Sheet testID="reach">
      <SheetTitle kicker={name} title="Ask your program to reach out" />
      <CrisisCard />
      {org.support_phone ? (
        <Card>
          <B>{name}: {org.support_phone}</B>
          {org.support_hours ? <Small>{org.support_hours}</Small> : null}
          <Btn kind="ind" mini label="Call now" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => dial(org.support_phone.replace(/[^\d+]/g, ''))} />
        </Card>
      ) : null}
      {org.identified ? (
        <>
          <Field label="Message" value={msg} onChangeText={setMsg} multiline maxLength={2000} testID="reach-msg" />
          <Small style={{ marginTop: 6 }}>It goes to the top of {name}'s alumni team inbox, marked as asking for support soon. They answer during their hours; it isn't watched around the clock.</Small>
          <Btn kind="pri" label={busy ? 'Sending…' : 'Send to my program'} disabled={busy || !msg.trim()} onPress={send} testID="reach-send" />
        </>
      ) : (
        <Card>
          <B>Messages need {name} to know who you are</B>
          <Small>Right now you're anonymous to your program. To message its team, let them see your first name and progress (never your journal, letters or notes). You can go back to anonymous any time.</Small>
          <Btn kind="ind" mini label="Let my program see me by name" style={{ marginTop: 8, alignSelf: 'flex-start' }} testID="reach-identify" onPress={async () => {
            try { await setIdentified(true); toast(`${name} can now see you by name.`); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't change that."); }
          }} />
        </Card>
      )}
      <Small style={{ marginTop: 10, color: C.soft }}>You can also call or text someone in your Seven from Support.</Small>
    </Sheet>
  );
}
