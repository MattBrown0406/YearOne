import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { audioUrl } from '../lib/remote';
import { Btn, Small } from './ui';

const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;

function Player({ uri, duration }: { uri: string; duration: number | null }) {
  const player = useAudioPlayer({ uri });
  // Voice notes from family should play even when the phone's silent switch is on.
  useEffect(() => { setAudioModeAsync({ playsInSilentMode: true }).catch(() => {}); }, []);
  const st = useAudioPlayerStatus(player);
  const total = st.duration || duration || 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
      <Btn
        kind="ind"
        mini
        label={st.playing ? 'Pause' : 'Play'}
        accessibilityLabel={st.playing ? 'Pause voice message' : 'Play voice message'}
        onPress={() => {
          if (st.playing) player.pause();
          else {
            if (st.didJustFinish || (total && st.currentTime >= total - 0.2)) player.seekTo(0);
            player.play();
          }
        }}
      />
      <Small>Voice note · {mmss(st.currentTime || 0)} / {mmss(total)}</Small>
    </View>
  );
}

/** A voice message from one of the person's people, streamed from private storage with a short-lived link. */
export function AudioNote({ path, duration }: { path: string; duration: number | null }) {
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    audioUrl(path).then((u) => { if (!live) return; if (u) setUri(u); else setFailed(true); });
    return () => { live = false; };
  }, [path]);
  if (failed) return <Small>This voice note couldn't load. Check your connection and try again.</Small>;
  if (!uri) return <Small>Loading voice note…</Small>;
  return <Player uri={uri} duration={duration} />;
}
