import React from 'react';
import { View } from 'react-native';
import { AudioNote } from '../components/Audio';
import { Sheet } from '../components/Overlays';
import { Btn, H2, Kicker, Quote, Small } from '../components/ui';
import type { Drawn } from '../domain/types';
import { useApp } from '../lib/store';
import { C } from '../lib/theme';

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
          <Small style={{ marginTop: 14 }}>Written in {e.f}'s own words through Pass it on{e.r ? `, ${e.r.split(' · ').pop()} when they wrote it` : ''}.</Small>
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
