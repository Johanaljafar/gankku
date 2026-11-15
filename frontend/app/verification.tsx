import Ionicons from "@react-native-vector-icons/ionicons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, upload, User } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/toast";
import { LocalFile } from "@/src/utils/upload";
import { makeStyles, useTheme } from "@/src/theme";

const VERIFIED_BLUE = "#0095F6"; // verified badge, same in every theme

type Doc = LocalFile | null;

export default function Verification() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { userId } = useAuth();
  const userQ = useQuery({ queryKey: ["user", userId], queryFn: () => api<User>(`/users/${userId}`) });
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [idDoc, setIdDoc] = useState<Doc>(null);
  const [selfie, setSelfie] = useState<Doc>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [camBlocked, setCamBlocked] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"));

  const pick = async (which: "id" | "selfie", camera: boolean) => {
    if (camera) {
      const perm = await ImagePicker.getCameraPermissionsAsync();
      let granted = perm.granted;
      if (!granted && perm.canAskAgain) granted = (await ImagePicker.requestCameraPermissionsAsync()).granted;
      if (!granted) {
        const again = await ImagePicker.getCameraPermissionsAsync();
        if (!again.canAskAgain) setCamBlocked(true);
        else toast("Izinkan kamera untuk memotret dokumen", "error");
        return;
      }
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"], quality: 0.85,
      cameraType: which === "selfie" ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
    };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const f = { uri: a.uri, name: a.fileName || `${which}.jpg`, mimeType: a.mimeType || "image/jpeg" };
    if (which === "id") setIdDoc(f);
    else setSelfie(f);
  };

  const submit = async () => {
    if (!name.trim()) return toast("Isi nama lengkap sesuai identitas", "error");
    if (!idDoc || !selfie) return toast("Lengkapi foto identitas dan selfie", "error");
    setSending(true);
    try {
      await upload("/verification", { name: name.trim(), text: note.trim() }, { passport: idDoc, photo: selfie });
      setSent(true);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setSending(false);
    }
  };

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
      <Pressable testID="verification-back-button" onPress={close} style={styles.back} hitSlop={6}>
        <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
      </Pressable>
      <Text style={styles.headerTitle}>Verifikasi Akun</Text>
      <View style={styles.back} />
    </View>
  );

  if (userQ.data?.verified || sent) {
    return (
      <View style={styles.root} testID="verification-screen">
        {header}
        <View style={styles.done} testID={sent ? "verification-sent" : "verification-already"}>
          <Ionicons name={sent ? "time-outline" : "checkmark-circle"} size={72} color={sent ? colors.brandPrimary : VERIFIED_BLUE} />
          <Text style={styles.doneTitle}>{sent ? "Permintaan terkirim" : "Akun Anda terverifikasi"}</Text>
          <Text style={styles.doneText}>
            {sent ? "Tim Gankku akan meninjau dokumen Anda. Lencana biru muncul di profil setelah disetujui." : "Lencana biru sudah tampil di profil dan post Anda."}
          </Text>
          <Pressable testID="verification-done-button" onPress={close} style={styles.primary}>
            <Text style={styles.primaryText}>Kembali ke profil</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="verification-screen">
      {header}
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.hero}>
          <Ionicons name="checkmark-circle" size={44} color={VERIFIED_BLUE} />
          <Text style={styles.heroTitle}>Dapatkan lencana biru</Text>
          <Text style={styles.heroText}>Lencana menandakan akun asli milik Anda. Dokumen hanya dilihat oleh admin Gankku.</Text>
        </View>

        {camBlocked && (
          <View style={styles.blocked} testID="verification-camera-blocked">
            <Text style={styles.blockedText}>Akses kamera ditolak. Aktifkan di Pengaturan atau pilih foto dari galeri.</Text>
            <Pressable testID="verification-open-settings" onPress={() => Linking.openSettings()} style={styles.settingsBtn}>
              <Text style={styles.settingsText}>Buka Pengaturan</Text>
            </Pressable>
          </View>
        )}

        <Text style={styles.label}>Nama lengkap (sesuai identitas)</Text>
        <TextInput testID="verification-name-input" value={name} onChangeText={setName} placeholder="Nama lengkap" placeholderTextColor={colors.muted} style={styles.input} />

        <Text style={styles.label}>Catatan untuk admin (opsional)</Text>
        <TextInput testID="verification-note-input" value={note} onChangeText={setNote} placeholder="Misal: kreator konten, tokoh komunitas..." placeholderTextColor={colors.muted} style={[styles.input, styles.multi]} multiline />

        <DocPicker title="Foto KTP / identitas" icon="card-outline" file={idDoc} testID="verification-id" onCamera={() => pick("id", true)} onGallery={() => pick("id", false)} />
        <DocPicker title="Selfie memegang identitas" icon="person-circle-outline" file={selfie} testID="verification-selfie" onCamera={() => pick("selfie", true)} onGallery={() => pick("selfie", false)} />

        <Pressable testID="verification-submit-button" onPress={submit} disabled={sending} style={[styles.primary, sending && { opacity: 0.7 }]}>
          {sending ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.primaryText}>Kirim permintaan</Text>}
        </Pressable>
      </KeyboardAwareScrollView>
    </View>
  );
}

function DocPicker({ title, icon, file, testID, onCamera, onGallery }: {
  title: string; icon: React.ComponentProps<typeof Ionicons>["name"]; file: Doc; testID: string; onCamera: () => void; onGallery: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.doc} testID={testID}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.docBox}>
        {file ? <Image source={{ uri: file.uri }} style={styles.docImg} contentFit="cover" testID={`${testID}-preview`} /> : <Ionicons name={icon} size={36} color={colors.muted} />}
      </View>
      <View style={styles.docActions}>
        <Pressable testID={`${testID}-camera`} onPress={onCamera} style={styles.secondary}>
          <Ionicons name="camera-outline" size={18} color={colors.onSurface} />
          <Text style={styles.secondaryText}>Kamera</Text>
        </Pressable>
        <Pressable testID={`${testID}-gallery`} onPress={onGallery} style={styles.secondary}>
          <Ionicons name="images-outline" size={18} color={colors.onSurface} />
          <Text style={styles.secondaryText}>Galeri</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.divider },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "700", color: c.onSurface },
  content: { padding: 16, gap: 8 },
  hero: { alignItems: "center", gap: 6, paddingVertical: 12 },
  heroTitle: { fontSize: 20, fontWeight: "800", color: c.onSurface },
  heroText: { fontSize: 14, color: c.muted, textAlign: "center", lineHeight: 20 },
  label: { fontSize: 13, fontWeight: "600", color: c.onSurface, marginTop: 8, marginBottom: 6 },
  input: { backgroundColor: c.surfaceSecondary, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, height: 50, fontSize: 16, color: c.onSurface },
  multi: { height: 90, paddingTop: 12, textAlignVertical: "top" },
  doc: {},
  docBox: { height: 150, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: c.border, alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: c.surfaceSecondary },
  docImg: { width: "100%", height: "100%" },
  docActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  secondary: { flex: 1, flexDirection: "row", gap: 6, height: 44, borderRadius: 10, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontSize: 14, fontWeight: "600", color: c.onSurface },
  primary: { height: 52, borderRadius: 12, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: 20, alignSelf: "stretch" },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  done: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 10 },
  doneTitle: { fontSize: 20, fontWeight: "800", color: c.onSurface, textAlign: "center" },
  doneText: { fontSize: 14, color: c.muted, textAlign: "center", lineHeight: 20 },
  blocked: { backgroundColor: c.brandTertiary, borderRadius: 12, padding: 12, gap: 8 },
  blockedText: { fontSize: 13, color: c.onBrandTertiary },
  settingsBtn: { alignSelf: "flex-start", height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.brandPrimary, justifyContent: "center" },
  settingsText: { color: c.onBrandPrimary, fontSize: 13, fontWeight: "700" },
}));
