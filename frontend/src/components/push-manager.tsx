import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Modal, Platform, Pressable, Text, View } from "react-native";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { makeStyles } from "@/src/theme";

// Foreground display + Android channel must exist before any push arrives (module scope, native only).
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
}
if (Platform.OS === "android") {
  Notifications.setNotificationChannelAsync("default", { name: "Default", importance: Notifications.AndroidImportance.MAX, sound: "default" });
}

const NUDGE_KEY = "pushNudgeAt";
const SCRIM = "rgba(0,0,0,0.5)"; // dim behind the dialog, same in every theme
const WEEK = 7 * 24 * 60 * 60 * 1000;

async function register(userId: string) {
  if (!Device.isDevice) return;
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") return;
  const token = await Notifications.getDevicePushTokenAsync();
  await api("/register-push", { method: "POST", body: { user_id: userId, platform: Platform.OS, device_token: token.data } });
}

/** Registers this phone for pushes on every app open, opens tapped notifications, and nudges weekly if blocked. */
export function PushManager() {
  const router = useRouter();
  const styles = useStyles();
  const { token, userId } = useAuth();
  const [nudge, setNudge] = useState(false);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const open = (data: Record<string, any> | undefined) => {
      const url = data?.deeplink || data?.action_url;
      if (typeof url !== "string" || !url) return;
      if (url.startsWith("http")) Linking.openURL(url);
      else router.push(url as any);
    };
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    Notifications.getLastNotificationResponseAsync().then((r) => r && open(r.notification.request.content.data));
    return () => sub.remove();
  }, [router]);

  useEffect(() => {
    if (Platform.OS === "web" || !token || !userId) return;
    register(userId).catch(() => {
      // push is optional; the app keeps working without it
    });
    (async () => {
      const { status, canAskAgain } = await Notifications.getPermissionsAsync();
      if (status !== "denied" || canAskAgain) return;
      const last = await AsyncStorage.getItem(NUDGE_KEY);
      if (last && Date.now() - Number(last) <= WEEK) return;
      setNudge(true);
    })();
  }, [token, userId]);

  const close = async (openSettings: boolean) => {
    setNudge(false);
    await AsyncStorage.setItem(NUDGE_KEY, String(Date.now()));
    if (openSettings) Linking.openSettings();
  };

  return (
    <Modal visible={nudge} transparent animationType="fade" onRequestClose={() => close(false)}>
      <View style={styles.backdrop}>
        <View style={styles.card} testID="push-nudge">
          <Text style={styles.title}>Aktifkan notifikasi</Text>
          <Text style={styles.body}>Biar tidak ketinggalan pesan, komentar, dan suka dari teman. Notifikasi Gankku sedang dimatikan di pengaturan HP.</Text>
          <Pressable testID="push-nudge-settings" onPress={() => close(true)} style={styles.primary}>
            <Text style={styles.primaryText}>Buka Pengaturan</Text>
          </Pressable>
          <Pressable testID="push-nudge-later" onPress={() => close(false)} style={styles.secondary}>
            <Text style={styles.secondaryText}>Nanti saja</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: SCRIM, alignItems: "center", justifyContent: "center", padding: 24 },
  card: { width: "100%", maxWidth: 360, borderRadius: 20, backgroundColor: c.surface, padding: 20, gap: 10 },
  title: { fontSize: 18, fontWeight: "800", color: c.onSurface },
  body: { fontSize: 14, lineHeight: 20, color: c.muted },
  primary: { height: 48, borderRadius: 12, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: 6 },
  primaryText: { color: c.onBrandPrimary, fontWeight: "700", fontSize: 15 },
  secondary: { height: 44, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: c.onSurface, fontWeight: "600", fontSize: 15 },
}));
