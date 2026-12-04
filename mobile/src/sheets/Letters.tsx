import React, { useEffect } from 'react';
import { AudioNote } from '../components/Audio';
import { Sheet } from '../components/Overlays';
import { Btn, H2, Kicker, Quote } from '../components/ui';
import * as D from '../domain/state';
import { markDelivered } from '../lib/remote';
import { useLoaded } from '../lib/store';
import { C } from '../lib/theme';

/** A sealed letter (opened for good the first time), or a letter for a hard day (any time). */
export function LetterSheet({ id }: { id: string }) {
  const { state: s, server, today, setState, closeSheet } = useLoaded();
  const all = D.allLetters(s, server.letters);
  const sealed = all.find((l) => l.id === id);
  const hardDay = s.selfLetters.find((l) => l.id === id && l.d < 0);
  const ready = !!sealed && D.daysSoberOn(s, today) >= sealed.d;
  const wasOpen = !!s.opened[id];
  useEffect(() => {
    if (sealed && ready && !s.opened[id]) {
      setState(D.openLetter(s, id, today));
      if (!sealed.self) markDelivered(id).catch(() => {});
    }
    // Opening happens once, when the sheet first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const l = sealed || (hardDay ? { ...hardDay, audioPath: null, duration: null, self: true } : null);
  if (!l || (sealed && !ready)) {
    return (
      <Sheet>
        <Kicker>Sealed letter</Kicker>
        <H2>{sealed ? `This one opens at day ${sealed.d}.` : 'Letter not found.'}</H2>
        <Btn kind="pri" label="OK" onPress={closeSheet} />
      </Sheet>
    );
  }
  return (
    <Sheet testID="letter">
      <Kicker style={{ color: C.bronze }}>{hardDay ? 'Your letter for a hard day' : wasOpen ? `Opened at day ${s.opened[id]}` : `Sealed letter · day ${l.d}`}</Kicker>
      <H2>From {l.f}</H2>
      {l.audioPath ? <AudioNote path={l.audioPath} duration={l.duration ?? null} /> : null}
      {l.x ? <Quote style={{ marginTop: 10 }}>{l.x}</Quote> : null}
      <Btn kind="pri" label="Keep it" onPress={closeSheet} />
    </Sheet>
  );
}
