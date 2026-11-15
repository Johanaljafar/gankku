import Ionicons from "@react-native-vector-icons/ionicons";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";

import { makeStyles, useTheme } from "@/src/theme";

WebBrowser.maybeCompleteAuthSession();

const WEB_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";
const ANDROID_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "";
const IOS_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";
// Google only issues tokens to native apps through a platform client ID; the web ID covers the browser.
const PLATFORM_READY = Platform.select({ android: !!ANDROID_ID, ios: !!IOS_ID, default: !!WEB_ID });

type Props = { onIdToken: (idToken: string) => Promise<void>; onError: (msg: string) => void };

export function GoogleButton(props: Props) {
  if (!PLATFORM_READY) {
    return <ButtonView onPress={() => props.onError("Login Google di HP sedang disiapkan. Untuk sekarang masuk dengan username dan password.")} />;
  }
  return <ReadyGoogleButton {...props} />;
}

function ReadyGoogleButton({ onIdToken, onError }: Props) {
  const [busy, setBusy] = useState(false);
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: WEB_ID,
    androidClientId: ANDROID_ID || undefined,
    iosClientId: IOS_ID || undefined,
    selectAccount: true,
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === "success") {
      const token = response.params.id_token;
      if (!token) {
        onError("Google tidak mengirim data login, coba lagi");
        setBusy(false);
        return;
      }
      onIdToken(token).finally(() => setBusy(false));
    } else {
      if (response.type === "error") onError("Login Google gagal, coba lagi");
      setBusy(false);
    }
  }, [response, onIdToken, onError]);

  return (
    <ButtonView
      busy={busy}
      disabled={!request}
      onPress={() => {
        setBusy(true);
        promptAsync().catch(() => {
          onError("Login Google gagal, coba lagi");
          setBusy(false);
        });
      }}
    />
  );
}

function ButtonView({ onPress, busy, disabled }: { onPress: () => void; busy?: boolean; disabled?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID="login-google-button" onPress={onPress} disabled={busy || disabled} style={({ pressed }) => [styles.btn, (pressed || disabled) && { opacity: 0.7 }]}>
      {busy ? (
        <ActivityIndicator color={colors.onSurface} />
      ) : (
        <View style={styles.row}>
          {/* Google brand colour stays the same in every theme */}
          <Ionicons name="logo-google" size={20} color="#4285F4" />
          <Text style={styles.text}>Lanjutkan dengan Google</Text>
        </View>
      )}
    </Pressable>
  );
}

export function OrDivider() {
  const styles = useStyles();
  return (
    <View style={styles.divider}>
      <View style={styles.line} />
      <Text style={styles.or}>atau</Text>
      <View style={styles.line} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  btn: { height: 52, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  text: { fontSize: 16, fontWeight: "600", color: c.onSurface },
  divider: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flex: 1, height: 1, backgroundColor: c.divider },
  or: { fontSize: 13, color: c.muted },
}));
