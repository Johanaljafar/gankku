import Ionicons from "@react-native-vector-icons/ionicons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { ActivityIndicator, Pressable, Text, TextInput, TextInputProps, View } from "react-native";

import { LocalFile } from "@/src/utils/upload";
import { makeStyles, useTheme } from "@/src/theme";

export function Field({ label, multiline, style, inputStyle, ...rest }: TextInputProps & { label: string; inputStyle?: TextInputProps["style"] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={style as any}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} multiline={multiline} style={[styles.input, multiline && styles.multi, inputStyle]} {...rest} />
    </View>
  );
}

/** Tap-to-pick cover photo from the gallery (no permission prompt needed for the system picker). */
export function CoverPicker({ file, onChange, label, testID }: { file: LocalFile | null; onChange: (f: LocalFile) => void; label: string; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85, allowsEditing: true, aspect: [16, 9] });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const type = a.mimeType === "image/png" ? "image/png" : "image/jpeg";
    onChange({ uri: a.uri, name: a.fileName || (type === "image/png" ? "cover.png" : "cover.jpg"), mimeType: type });
  };
  return (
    <Pressable testID={testID} onPress={pick} style={({ pressed }) => [styles.cover, pressed && { opacity: 0.8 }]}>
      {file ? (
        <Image source={{ uri: file.uri }} style={styles.coverImg} contentFit="cover" testID={`${testID}-preview`} />
      ) : (
        <View style={styles.coverEmpty}>
          <Ionicons name="image-outline" size={32} color={colors.muted} />
          <Text style={styles.coverText}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function PrimaryButton({ label, onPress, busy, testID, icon }: { label: string; onPress: () => void; busy?: boolean; testID: string; icon?: React.ComponentProps<typeof Ionicons>["name"] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} disabled={busy} style={({ pressed }) => [styles.primary, (busy || pressed) && { opacity: 0.75 }]}>
      {busy ? (
        <ActivityIndicator color={colors.onBrandPrimary} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={18} color={colors.onBrandPrimary} />}
          <Text style={styles.primaryText}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function ProgressBar({ percent, testID }: { percent: number; testID?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.track} testID={testID}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, percent))}%` }]} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  label: { fontSize: 13, fontWeight: "600", color: c.onSurface, marginTop: 12, marginBottom: 6 },
  input: { backgroundColor: c.surfaceSecondary, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, height: 50, fontSize: 16, color: c.onSurface },
  multi: { height: 110, paddingTop: 12, textAlignVertical: "top" },
  cover: { height: 180, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderStyle: "dashed", borderColor: c.border, backgroundColor: c.surfaceSecondary },
  coverImg: { width: "100%", height: "100%" },
  coverEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6 },
  coverText: { fontSize: 14, color: c.muted, fontWeight: "500" },
  primary: { flexDirection: "row", gap: 8, height: 52, borderRadius: 12, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginTop: 24 },
  primaryText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  track: { height: 8, borderRadius: 4, backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4, backgroundColor: c.brandPrimary },
}));
