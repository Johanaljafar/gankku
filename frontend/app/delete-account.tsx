import Ionicons from "@react-native-vector-icons/ionicons";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Field } from "@/src/components/form-ui";
import { ScreenHeader } from "@/src/components/screen-header";
import { makeStyles, useTheme } from "@/src/theme";

const LOST = [
  "Profil, foto, video, reel, dan story Anda",
  "Semua postingan, komentar, dan reaksi",
  "Pesan chat, grup, halaman, acara, dan penggalangan dana milik Anda",
  "Akun yang sama di website gankku.sbs",
];

export default function DeleteAccount() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!password) return setError("Masukkan password Anda");
    if (!confirmed) return setError("Centang pernyataan di atas untuk melanjutkan");
    setError("");
    setBusy(true);
    try {
      await api("/auth/delete-account", { method: "POST", body: { password } });
      qc.clear();
      await signOut();
      router.replace("/login");
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <View style={styles.root} testID="delete-account-screen">
      <ScreenHeader title="Hapus Akun" testID="delete-account" />
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.iconWrap}>
          <Ionicons name="warning-outline" size={36} color={colors.error} />
        </View>
        <Text style={styles.title}>Hapus akun secara permanen?</Text>
        <Text style={styles.sub}>Tindakan ini tidak bisa dibatalkan. Data berikut akan dihapus:</Text>
        <View style={styles.list}>
          {LOST.map((t) => (
            <View key={t} style={styles.item}>
              <Ionicons name="close-circle" size={18} color={colors.error} />
              <Text style={styles.itemText}>{t}</Text>
            </View>
          ))}
        </View>

        <Pressable testID="delete-account-confirm-checkbox" onPress={() => setConfirmed((v) => !v)} style={styles.check} hitSlop={6}>
          <Ionicons name={confirmed ? "checkbox" : "square-outline"} size={24} color={confirmed ? colors.error : colors.muted} />
          <Text style={styles.checkText}>Saya mengerti akun dan semua data saya akan dihapus permanen</Text>
        </Pressable>

        <Field testID="delete-account-password-input" label="Password" value={password} onChangeText={setPassword} placeholder="Masukkan password untuk konfirmasi" secureTextEntry autoCapitalize="none" autoCorrect={false} />
        {error ? <Text style={styles.error} testID="delete-account-error">{error}</Text> : null}

        <Pressable testID="delete-account-submit-button" onPress={submit} disabled={busy} style={({ pressed }) => [styles.danger, (busy || pressed) && { opacity: 0.8 }]}>
          {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.dangerText}>Hapus akun saya</Text>}
        </Pressable>
        <Pressable testID="delete-account-cancel-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))} style={styles.cancel}>
          <Text style={styles.cancelText}>Batal</Text>
        </Pressable>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  content: { padding: 16 },
  iconWrap: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.surfaceSecondary, alignItems: "center", justifyContent: "center", alignSelf: "center", marginTop: 8 },
  title: { fontSize: 20, fontWeight: "800", color: c.onSurface, textAlign: "center", marginTop: 16 },
  sub: { fontSize: 14, color: c.muted, textAlign: "center", marginTop: 6, lineHeight: 20 },
  list: { marginTop: 16, gap: 10, padding: 14, borderRadius: 14, backgroundColor: c.surfaceSecondary },
  item: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  itemText: { flex: 1, fontSize: 14, color: c.onSurface, lineHeight: 20 },
  check: { flexDirection: "row", gap: 10, alignItems: "center", marginTop: 16, minHeight: 44 },
  checkText: { flex: 1, fontSize: 14, color: c.onSurface, lineHeight: 20 },
  error: { color: c.error, fontSize: 14, marginTop: 10 },
  danger: { height: 52, borderRadius: 12, backgroundColor: c.error, alignItems: "center", justifyContent: "center", marginTop: 24 },
  dangerText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  cancel: { height: 48, alignItems: "center", justifyContent: "center", marginTop: 8 },
  cancelText: { fontSize: 15, fontWeight: "600", color: c.onSurface },
}));
