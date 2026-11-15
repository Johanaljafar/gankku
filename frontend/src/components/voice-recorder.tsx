import Ionicons from "@react-native-vector-icons/ionicons";
import {
  AudioModule, AudioQuality, IOSOutputFormat, RecordingOptions, RecordingPresets,
  setAudioModeAsync, useAudioRecorder, useAudioRecorderState,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";

import { makeStyles, useTheme } from "@/src/theme";

const MIN_MS = 800;
const MAX_MS = 60000;
const CANCEL_DX = -90;

// iOS records WAV (the site's sound upload accepts .wav and every player handles it);
// Android records AAC, which the site stores and players sniff fine.
const VOICE_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: Platform.OS === "ios" ? ".wav" : ".m4a",
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
  ios: {
    extension: ".wav",
    outputFormat: IOSOutputFormat.LINEARPCM,
    audioQuality: AudioQuality.HIGH,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
};

const fmt = (ms: number) => {
  const t = Math.floor(ms / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** Hold-to-record voice messages: release sends, slide left or trash cancels. */
export function useVoiceRecorder(onRecorded: (uri: string, mime: string) => void, onError: (msg: string) => void) {
  const recorder = useAudioRecorder(VOICE_OPTIONS);
  const state = useAudioRecorderState(recorder, 200);
  const [recording, setRecording] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const recordingRef = useRef(false);
  const holding = useRef(false);
  const startedAt = useRef(0);

  const start = async () => {
    if (Platform.OS === "web") {
      onError("Pesan suara hanya tersedia di aplikasi HP");
      return;
    }
    holding.current = true;
    const perm = await AudioModule.getRecordingPermissionsAsync();
    if (!perm.granted) {
      holding.current = false;
      if (!perm.canAskAgain) return setBlocked(true);
      const asked = await AudioModule.requestRecordingPermissionsAsync();
      if (!asked.granted) {
        if (!asked.canAskAgain) setBlocked(true);
        else onError("Izinkan mikrofon untuk mengirim pesan suara");
      }
      return; // permission prompt shown: the next hold records
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!holding.current) {
        // finger lifted during setup: don't record, and restore normal playback routing
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        onError("Tahan tombol mikrofon untuk merekam");
        return;
      }
      recorder.record();
    } catch {
      holding.current = false;
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      onError("Tidak bisa mulai merekam, coba lagi");
      return;
    }
    recordingRef.current = true;
    startedAt.current = Date.now();
    setRecording(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const finish = async (send: boolean) => {
    holding.current = false;
    if (!recordingRef.current) return;
    recordingRef.current = false;
    setRecording(false);
    try {
      await recorder.stop();
    } catch {
      onError("Rekaman gagal disimpan");
      return;
    } finally {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
    if (!send) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    if (Date.now() - startedAt.current < MIN_MS) return onError("Tahan tombol mikrofon untuk merekam");
    if (recorder.uri) onRecorded(recorder.uri, Platform.OS === "ios" ? "audio/wav" : "audio/mp4");
  };

  useEffect(() => {
    if (recording && state.durationMillis >= MAX_MS) finish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, state.durationMillis]);

  return { recording, blocked, setBlocked, durationMs: state.durationMillis, start, send: () => finish(true), cancel: () => finish(false) };
}

export function MicButton({ onStart, onSend, onCancel, recording }: {
  onStart: () => void; onSend: () => void; onCancel: () => void; recording: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const cancelled = useRef(false);
  const begin = () => {
    cancelled.current = false;
    onStart();
  };
  const slideCancel = () => {
    if (!cancelled.current) {
      cancelled.current = true;
      onCancel();
    }
  };
  const end = () => {
    if (!cancelled.current) onSend();
  };
  // Pan with minDistance 0 keeps tracking the finger anywhere on screen (no 20px press-out).
  const gesture = Gesture.Pan()
    .minDistance(0)
    .shouldCancelWhenOutside(false)
    .onBegin(() => runOnJS(begin)())
    .onUpdate((e) => {
      if (e.translationX < CANCEL_DX) runOnJS(slideCancel)();
    })
    .onFinalize(() => runOnJS(end)());

  if (Platform.OS === "web") {
    return (
      <Pressable testID="chat-mic-button" accessibilityLabel="Tahan untuk merekam pesan suara" onPress={onStart} style={styles.mic}>
        <Ionicons name="mic" size={20} color={colors.onBrandPrimary} />
      </Pressable>
    );
  }
  return (
    <GestureDetector gesture={gesture}>
      <View testID="chat-mic-button" accessibilityLabel="Tahan untuk merekam pesan suara" style={[styles.mic, recording && styles.micActive]}>
        <Ionicons name="mic" size={recording ? 26 : 20} color={colors.onBrandPrimary} />
      </View>
    </GestureDetector>
  );
}

export function RecordingBar({ durationMs, onCancel }: { durationMs: number; onCancel: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.bar} testID="voice-recording-bar">
      <Pressable testID="voice-cancel-button" onPress={onCancel} style={styles.trash} hitSlop={6} accessibilityLabel="Batalkan rekaman">
        <Ionicons name="trash-outline" size={22} color={colors.error} />
      </Pressable>
      <View style={styles.dot} />
      <Text style={styles.timer}>{fmt(durationMs)}</Text>
      <Text style={styles.hint} numberOfLines={1}>‹ geser untuk batal · lepas untuk kirim</Text>
    </View>
  );
}

export function MicBlockedBar({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.blocked} testID="mic-blocked-bar">
      <Ionicons name="mic-off-outline" size={20} color={colors.error} />
      <Text style={styles.blockedText}>Akses mikrofon ditolak. Aktifkan di Pengaturan untuk pesan suara.</Text>
      <Pressable testID="mic-open-settings" onPress={() => Linking.openSettings()} style={styles.settingsBtn}>
        <Text style={styles.settingsText}>Buka Pengaturan</Text>
      </Pressable>
      <Pressable testID="mic-blocked-close" onPress={onClose} hitSlop={8} style={styles.closeBtn}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  mic: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  micActive: { transform: [{ scale: 1.25 }], backgroundColor: c.error },
  bar: { flex: 1, height: 44, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.surfaceSecondary, borderRadius: 22, paddingRight: 12 },
  trash: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.error },
  timer: { fontSize: 15, fontWeight: "700", color: c.onSurface, minWidth: 40 },
  hint: { flex: 1, fontSize: 12, color: c.muted },
  blocked: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.brandTertiary },
  blockedText: { flex: 1, fontSize: 13, color: c.onBrandTertiary },
  settingsBtn: { height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: c.brandPrimary, justifyContent: "center" },
  settingsText: { color: c.onBrandPrimary, fontSize: 13, fontWeight: "700" },
  closeBtn: { width: 32, height: 36, alignItems: "center", justifyContent: "center" },
}));
