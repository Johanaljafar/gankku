import Ionicons from "@react-native-vector-icons/ionicons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";

import { makeStyles, useTheme } from "@/src/theme";

// Only one voice message plays at a time.
let stopCurrent: (() => void) | null = null;

const fmt = (s: number) => {
  const t = Math.max(0, Math.round(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** Voice message bubble: play/pause, progress bar and time. */
export function VoiceBubble({ uri, mine, testID }: { uri: string; mine: boolean; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const duration = status.duration || 0;
  const progress = duration ? Math.min(1, status.currentTime / duration) : 0;
  useEffect(() => () => {
    stopCurrent = null; // player is released on unmount; never call into it later
  }, []);
  const fg = mine ? colors.onBrandPrimary : colors.onSurface;

  const toggle = () => {
    if (status.playing) player.pause();
    else {
      if (stopCurrent) stopCurrent();
      stopCurrent = () => player.pause();
      if (status.didJustFinish || (duration && status.currentTime >= duration - 0.05)) player.seekTo(0);
      player.play();
    }
  };

  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]} testID={testID}>
      <Pressable onPress={toggle} style={styles.play} hitSlop={6} testID={`${testID}-play`} accessibilityLabel={status.playing ? "Jeda" : "Putar pesan suara"}>
        <Ionicons name={status.playing ? "pause" : "play"} size={22} color={fg} />
      </Pressable>
      <View style={styles.track}>
        <View style={[styles.trackBg, { backgroundColor: fg, opacity: 0.3 }]} />
        <View style={[styles.trackFill, { backgroundColor: fg, width: `${progress * 100}%` }]} />
      </View>
      <Text style={[styles.time, { color: fg }]}>{fmt(status.playing || status.currentTime > 0 ? status.currentTime : duration)}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bubble: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 22, paddingHorizontal: 8, height: 48, width: 220 },
  mine: { backgroundColor: c.brandPrimary, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: c.surfaceSecondary, borderBottomLeftRadius: 6 },
  play: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  track: { flex: 1, height: 4, justifyContent: "center" },
  trackBg: { position: "absolute", left: 0, right: 0, height: 4, borderRadius: 2 },
  trackFill: { height: 4, borderRadius: 2 },
  time: { fontSize: 12, fontWeight: "600", minWidth: 34, textAlign: "right" },
}));
