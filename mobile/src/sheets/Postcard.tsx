import React, { useState } from 'react';
import { View } from 'react-native';
import { AudioNote } from '../components/Audio';
import { Sheet } from '../components/Overlays';
import { Btn, Check, Choice, H2, Kicker, Quote, Small } from '../components/ui';
import type { Drawn } from '../domain/types';
import { blockNoteWriter, reportNote } from '../lib/remote';
import { useApp } from '../lib/store';
import { C } from '../lib/theme';

type Reason = 'not-helpful' | 'harmful' | 'contact' | 'other';

/** Anyone who receives a Pass it on note can report it. A report hides it for everyone until an admin decides. */
export function Report({ id }: { id: string }) {
  const { toast, refreshServer } = useApp();
  const [open, setOpen] = useState(false);
  const [block, setBlock] = useState(true);
  const [why, setWhy] = useState<Reason>('not-helpful');
  const [done, setDone] = useState(false);
  if (done) return <Small style={{ marginTop: 8 }}>Thanks. A reviewer will look at it.{block ? " You won't see notes from this writer again." : ''}</Small>;
  if (!open) return <Btn kind="ghost" mini label="Report this note" onPress={() => setOpen(true)} style={{ marginTop: 10, alignSelf: 'flex-start' }} />;
  return (
    <View style={{ marginTop: 8 }}>
      <Choice
        label="What's wrong with it?"
        options={[['not-helpful', "It doesn't help anyone stay sober"], ['harmful', 'It is hurtful or encourages using'], ['contact', 'It tries to make contact outside the app'], ['other', 'Something else']]}
        value={why}
        onChange={setWhy}
      />
      <Check label="Stop showing me notes from this writer" value={block} onChange={setBlock} />
      <Btn kind="ind" mini label="Send report" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={async () => {
        try { await reportNote(id, why); if (block) { await blockNoteWriter(id); refreshServer(); } setDone(true); } catch (err) { toast(err instanceof Error ? err.message : "Couldn't send the report."); }
      }} />
    </View>
  );
}

export function PostcardSheet({ card: e, why }: { card: Drawn; why?: string }) {
  const { closeSheet, state } = useApp();
  const name = state?.profile.name.trim() || 'friend';
  const rare = e.t === 'b';
  const k = (e.src === 'p' ? 'Postcard from your people' : e.src === 'c' ? 'Postcard from someone further along' : 'Postcard from Year One') + (rare ? ' · a rare one' : '');
  return (
    <Sheet testID="postcard">
      <Kicker style={rare ? { color: C.bronze } : undefined}>{k}</Kicker>
      {why ? <Small style={{ marginTop: 4 }}>{why}</Small> : null}
      {e.src === 'p' ? (
        <>
          <H2 style={{ marginTop: 10 }}>{e.f}{e.r ? <Small> {e.r}</Small> : null}</H2>
          {e.audioPath ? <AudioNote path={e.audioPath} duration={e.duration ?? null} /> : <Small>Written note</Small>}
          {e.x ? <Quote style={{ marginTop: 12 }}>{e.x}</Quote> : null}
        </>
      ) : e.src === 'c' ? (
        <>
          <H2 style={{ marginTop: 10 }}>{e.f}{e.r ? <Small> {e.r}</Small> : null}</H2>
          <Quote style={{ marginTop: 12 }}>{e.x}</Quote>
          <Small style={{ marginTop: 14 }}>Written in {e.f}'s own words through Pass it on{e.r ? `, ${e.r.split(' · ').pop()} when they wrote it` : ''}. A reviewer read it before it reached you.</Small>
          <Report id={e.id} />
        </>
      ) : (
        <>
          <H2 style={{ marginTop: 10 }}>For you, {name}</H2>
          <Quote style={{ marginTop: 12 }}>{e.x}</Quote>
          <Small style={{ marginTop: 14 }}>Picked for you: {(e.why || []).join(' · ')}. Written by the Year One team.</Small>
        </>
      )}
      <View style={{ marginTop: 6 }}>
        <Btn kind="pri" label="Keep going" onPress={closeSheet} testID="postcard-done" />
      </View>
    </Sheet>
  );
}
