import Ionicons from "@react-native-vector-icons/ionicons";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Linking, Modal, Platform, Pressable, Text, View } from "react-native";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, useTheme } from "@/src/theme";

export const REEL_DURATIONS = [15, 30, 60] as const;
export const MAX_REEL_SECONDS = 60;

type Step = "choose" | "explain" | "blocked";

/** Bottom sheet: record a 15/30/60s reel with the camera (with permission handling) or pick from gallery. */
export function ReelCreateSheet({ visible, onClose, onPicked }: {
  visible: boolean;
  onClose: () => void;
  onPicked: (asset: ImagePicker.ImagePickerAsset) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [duration, setDuration] = useState<number>(30);
  const [step, setStep] = useState<Step>("choose");
  const [error, setError] = useState("");
  const [camPerm, requestCam] = ImagePicker.useCameraPermissions();

  const close = () => {
    setStep("choose");
    setError("");
    onClose();
  };

  const launchCamera = async () => {
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ["videos"],
      videoMaxDuration: duration,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
      cameraType: ImagePicker.CameraType.back,
    });
    if (!res.canceled && res.assets[0]) {
      close();
      onPicked(res.assets[0]);
    }
  };

  const ensurePermissions = async (): Promise<boolean> => {
    let cam = camPerm;
    if (!cam?.granted) cam = await requestCam();
    if (!cam.granted) {
      setStep(cam.canAskAgain ? "explain" : "blocked");
      return false;
    }
    // The system camera asks for the microphone itself on the first video recording.
    return true;
  };

  const record = async () => {
    setError("");
    if (Platform.OS === "web") {
      setError("Perekaman kamera hanya tersedia di aplikasi HP. Pilih video dari galeri.");
      return;
    }
    const alreadyGranted = camPerm?.granted;
    if (!alreadyGranted && step === "choose" && (!camPerm || camPerm.status === "undetermined")) {
      setStep("explain"); // short pre-permission explanation first
      return;
    }
    if (await ensurePermissions()) await launchCamera();
  };

  const pickGallery = async () => {
    setError("");
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], videoMaxDuration: MAX_REEL_SECONDS, quality: 1 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    if (a.duration && a.duration / 1000 > MAX_REEL_SECONDS + 1) {
      setError(`Video terlalu panjang. Maksimal ${MAX_REEL_SECONDS} detik.`);
      return;
    }
    close();
    onPicked(a);
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} testID="reel-sheet-backdrop">
        <Animated.View entering={SlideInDown.duration(220)} style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} testID="reel-create-sheet">
          <Pressable onPress={() => {}}>
            <View style={styles.handle} />
            {step === "choose" && (
              <>
                <Text style={styles.title}>Buat reel</Text>
                <Text style={styles.label}>Durasi rekaman</Text>
                <View style={styles.durations}>
                  {REEL_DURATIONS.map((d) => (
                    <Pressable key={d} testID={`reel-duration-${d}`} onPress={() => setDuration(d)} style={[styles.chip, duration === d && styles.chipActive]}>
                      <Text style={[styles.chipText, duration === d && styles.chipTextActive]}>{d} detik</Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable testID="reel-record-button" onPress={record} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}>
                  <Ionicons name="videocam" size={20} color={colors.onBrandPrimary} />
                  <Text style={styles.primaryText}>Rekam {duration} detik</Text>
                </Pressable>
                <Pressable testID="reel-gallery-button" onPress={pickGallery} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.85 }]}>
                  <Ionicons name="images-outline" size={20} color={colors.onSurface} />
                  <Text style={styles.secondaryText}>Pilih dari galeri (maks. {MAX_REEL_SECONDS} detik)</Text>
                </Pressable>
              </>
            )}
            {step === "explain" && (
              <View style={styles.center} testID="reel-permission-explain">
                <View style={styles.iconCircle}>
                  <Ionicons name="camera-outline" size={32} color={colors.brandPrimary} />
                </View>
                <Text style={styles.title}>Izinkan kamera & mikrofon</Text>
                <Text style={styles.body}>Gankku memerlukan kamera dan mikrofon agar Anda bisa merekam reel langsung dari aplikasi.</Text>
                <Pressable
                  testID="reel-permission-continue"
                  onPress={async () => {
                    if (await ensurePermissions()) {
                      setStep("choose");
                      await launchCamera();
                    }
                  }}
                  style={styles.primary}
                >
                  <Text style={styles.primaryText}>Lanjutkan</Text>
                </Pressable>
                <Pressable testID="reel-permission-gallery" onPress={() => setStep("choose")} style={styles.secondary}>
                  <Text style={styles.secondaryText}>Nanti saja</Text>
                </Pressable>
              </View>
            )}
            {step === "blocked" && (
              <View style={styles.center} testID="reel-permission-blocked">
                <View style={styles.iconCircle}>
                  <Ionicons name="lock-closed-outline" size={30} color={colors.error} />
                </View>
                <Text style={styles.title}>Akses kamera ditolak</Text>
                <Text style={styles.body}>Aktifkan kamera dan mikrofon untuk Gankku di Pengaturan, atau pilih video dari galeri.</Text>
                <Pressable testID="reel-open-settings" onPress={() => Linking.openSettings()} style={styles.primary}>
                  <Ionicons name="settings-outline" size={18} color={colors.onBrandPrimary} />
                  <Text style={styles.primaryText}>Buka Pengaturan</Text>
                </Pressable>
                <Pressable testID="reel-blocked-gallery" onPress={pickGallery} style={styles.secondary}>
                  <Text style={styles.secondaryText}>Pilih dari galeri</Text>
                </Pressable>
              </View>
            )}
            {error ? <Text style={styles.error} testID="reel-sheet-error">{error}</Text> : null}
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, marginBottom: 12 },
  title: { fontSize: 18, fontWeight: "700", color: c.onSurface, textAlign: "center", marginBottom: 12 },
  label: { fontSize: 13, fontWeight: "600", color: c.muted, marginBottom: 8 },
  durations: { flexDirection: "row", gap: 8, marginBottom: 16 },
  chip: { flex: 1, height: 44, borderRadius: 22, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: c.onSurface, borderColor: c.onSurface },
  chipText: { fontSize: 14, fontWeight: "600", color: c.onSurface },
  chipTextActive: { color: c.surface },
  primary: { flexDirection: "row", gap: 8, height: 50, borderRadius: 12, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", alignSelf: "stretch" },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  secondary: { flexDirection: "row", gap: 8, height: 50, borderRadius: 12, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center", marginTop: 10, alignSelf: "stretch" },
  secondaryText: { color: c.onSurface, fontSize: 15, fontWeight: "600" },
  center: { alignItems: "center" },
  iconCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  body: { fontSize: 14, color: c.muted, textAlign: "center", lineHeight: 20, marginBottom: 16 },
  error: { color: c.error, fontSize: 14, textAlign: "center", marginTop: 12 },
}));
