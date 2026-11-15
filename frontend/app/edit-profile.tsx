import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, upload, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Avatar } from "@/src/components/avatar";
import { useToast } from "@/src/components/toast";
import { LocalFile } from "@/src/utils/upload";
import { makeStyles, useTheme } from "@/src/theme";

export default function EditProfile() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const { userId } = useAuth();
  const userQ = useQuery({ queryKey: ["user", userId], queryFn: () => api<User>(`/users/${userId}`) });
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [about, setAbout] = useState("");
  const [avatar, setAvatar] = useState<LocalFile | null>(null);
  const [cover, setCover] = useState<LocalFile | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const u = userQ.data;
    if (!u) return;
    const parts = u.name === u.username ? [""] : u.name.split(" ");
    setFirst(parts[0] ?? "");
    setLast(parts.slice(1).join(" "));
    setAbout(u.about);
  }, [userQ.data]);

  const pick = async (kind: "avatar" | "cover") => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85, allowsEditing: true, aspect: kind === "avatar" ? [1, 1] : [16, 9] });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const f = { uri: a.uri, name: a.fileName || `${kind}.jpg`, mimeType: a.mimeType || "image/jpeg" };
    if (kind === "avatar") setAvatar(f);
    else setCover(f);
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"));

  const save = async () => {
    setSaving(true);
    try {
      const files: Record<string, LocalFile> = {};
      if (avatar) files.avatar = avatar;
      if (cover) files.cover = cover;
      await upload("/me", { first_name: first.trim(), last_name: last.trim(), about: about.trim() }, files);
      await qc.invalidateQueries({ queryKey: ["user", userId] });
      qc.invalidateQueries({ queryKey: ["user-posts", userId] });
      toast("Profil diperbarui", "success");
      close();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const u = userQ.data;

  return (
    <View style={styles.root} testID="edit-profile-screen">
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable testID="edit-profile-cancel" onPress={close} style={styles.headerBtn} hitSlop={6}>
          <Text style={styles.cancel}>Batal</Text>
        </Pressable>
        <Text style={styles.title}>Edit Profil</Text>
        <Pressable testID="edit-profile-save" onPress={save} disabled={saving || !u} style={[styles.saveBtn, (saving || !u) && { opacity: 0.5 }]}>
          {saving ? <ActivityIndicator color={colors.onBrandPrimary} size="small" /> : <Text style={styles.saveText}>Simpan</Text>}
        </Pressable>
      </View>

      {!u ? (
        <ActivityIndicator style={{ marginTop: 48 }} color={colors.brandPrimary} />
      ) : (
        <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
          <Pressable testID="edit-cover-button" onPress={() => pick("cover")} style={styles.cover}>
            {cover || u.cover ? <Image source={{ uri: cover?.uri ?? u.cover }} style={styles.abs} contentFit="cover" /> : null}
            <View style={styles.camBadge}>
              <Ionicons name="camera" size={16} color={colors.onSurfaceInverse} />
              <Text style={styles.camText}>Ganti sampul</Text>
            </View>
          </Pressable>
          <Pressable testID="edit-avatar-button" onPress={() => pick("avatar")} style={styles.avatarWrap}>
            <Avatar uri={avatar?.uri ?? u.avatar} name={u.name} size={96} />
            <View style={styles.avatarCam}>
              <Ionicons name="camera" size={16} color={colors.onBrandPrimary} />
            </View>
          </Pressable>

          <View style={styles.form}>
            <Field label="Nama depan" value={first} onChange={setFirst} testID="edit-first-name-input" />
            <Field label="Nama belakang" value={last} onChange={setLast} testID="edit-last-name-input" />
            <Field label="Tentang saya" value={about} onChange={setAbout} testID="edit-about-input" multiline />
          </View>
        </KeyboardAwareScrollView>
      )}
    </View>
  );
}

function Field({ label, value, onChange, testID, multiline }: { label: string; value: string; onChange: (v: string) => void; testID: string; multiline?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        placeholderTextColor={colors.muted}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider },
  headerBtn: { minWidth: 60, height: 44, justifyContent: "center" },
  cancel: { fontSize: 16, color: c.onSurface },
  title: { fontSize: 17, fontWeight: "600", color: c.onSurface },
  saveBtn: { minWidth: 76, height: 36, borderRadius: 999, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  saveText: { color: c.onBrandPrimary, fontWeight: "600", fontSize: 15 },
  cover: { height: 160, backgroundColor: c.brandSecondary, justifyContent: "flex-end", alignItems: "flex-end", padding: 12 },
  abs: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  camBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: c.surfaceInverse, paddingHorizontal: 12, height: 36, borderRadius: 18, opacity: 0.9 },
  camText: { color: c.onSurfaceInverse, fontSize: 13, fontWeight: "600" },
  avatarWrap: { marginTop: -48, marginLeft: 16, alignSelf: "flex-start", padding: 4, borderRadius: 999, backgroundColor: c.surface },
  avatarCam: { position: "absolute", right: 4, bottom: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.surface },
  form: { padding: 16, gap: 16 },
  label: { fontSize: 13, fontWeight: "600", color: c.onSurface, marginBottom: 6 },
  input: { backgroundColor: c.surfaceSecondary, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, height: 50, fontSize: 16, color: c.onSurface },
  multiline: { height: 110, paddingTop: 12, textAlignVertical: "top" },
}));
