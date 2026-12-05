import React, { useState } from 'react';
import { Linking } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, LinkBtn, Quote, Small, T } from '../components/ui';
import { standardsUrl } from '../lib/config';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C } from '../lib/theme';

export type Strike = { id: string; note_body: string; created_at: string };

/** Shown once, the first time someone signs in after a 24-hour suspension. */
export function StrikeSheet({ strike }: { strike: Strike }) {
  const { closeSheet, toast } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Sheet testID="strike">
      <SheetTitle kicker="Community Standards" title="Your access is restored" />
      <T>
        Your account was suspended for 24 hours because a message you sent broke Year One's Community Standards. Pass it on notes reach people in their first week of recovery, so every word has to help someone stay sober.
      </T>
      <Card>
        <Small>The message that broke the standards</Small>
        {strike.note_body ? <Quote size={17} style={{ marginTop: 6 }}>{strike.note_body}</Quote> : <Small muted={false} style={{ marginTop: 6 }}>(The message is no longer available.)</Small>}
        <Small style={{ marginTop: 6 }}>{new Date(strike.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</Small>
      </Card>
      <Card style={{ backgroundColor: C.coralTint }}>
        <B style={{ color: C.coralInk }}>A second violation will result in account deletion.</B>
        <Small muted={false} style={{ marginTop: 4 }}>That would remove your account and everything in it, permanently.</Small>
      </Card>
      <LinkBtn label="Read the Community Standards" onPress={() => Linking.openURL(standardsUrl()).catch(() => {})} />
      <Small>Think this was a mistake? Email support@yearoneapp.com and a person will look at it again.</Small>
      <Btn
        kind="pri"
        label="I understand"
        disabled={busy}
        testID="strike-ok"
        onPress={async () => {
          setBusy(true);
          const { error } = await supabase.rpc('acknowledge_strike', { p_id: strike.id });
          setBusy(false);
          if (error) { toast("Couldn't save that. Check your connection and try again."); return; }
          closeSheet();
        }}
      />
    </Sheet>
  );
}
