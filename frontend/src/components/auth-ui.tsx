import Ionicons from "@react-native-vector-icons/ionicons";
import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, useTheme } from "@/src/theme";

export const LOGO = "https://gankku.sbs/themes/wowonder/img/logo.jpg";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const styles = useAuthStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]}
      >
        <Image source={{ uri: LOGO }} style={styles.logo} contentFit="cover" testID="auth-logo" />
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <View style={styles.form}>{children}</View>
      </KeyboardAwareScrollView>
    </View>
  );
}

type FieldProps = React.ComponentProps<typeof TextInput> & { label: string; secure?: boolean };

export function Field({ label, secure, ...rest }: FieldProps) {
  const styles = useAuthStyles();
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(!!secure);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputWrap}>
        <TextInput
          {...rest}
          secureTextEntry={hidden}
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        {secure && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={8} testID={`${rest.testID}-toggle`}>
            <Ionicons name={hidden ? "eye-outline" : "eye-off-outline"} size={20} color={colors.muted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function PrimaryButton({ title, onPress, loading, testID }: { title: string; onPress: () => void; loading?: boolean; testID: string }) {
  const styles = useAuthStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} disabled={loading} style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}>
      {loading ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.buttonText}>{title}</Text>}
    </Pressable>
  );
}

export const useAuthStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  content: { paddingHorizontal: 24, flexGrow: 1 },
  logo: { width: 96, height: 96, borderRadius: 24, marginBottom: 24, backgroundColor: c.surfaceInverse },
  title: { fontSize: 28, fontWeight: "700", color: c.onSurface, letterSpacing: -0.5 },
  subtitle: { fontSize: 15, color: c.muted, marginTop: 6, lineHeight: 22 },
  form: { marginTop: 32, gap: 16 },
  label: { fontSize: 13, fontWeight: "600", color: c.onSurface, marginBottom: 6 },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.surfaceSecondary,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 14,
    height: 50,
  },
  input: { flex: 1, fontSize: 16, color: c.onSurface, height: "100%" },
  button: {
    height: 52,
    borderRadius: 999,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  buttonText: { color: c.onBrandPrimary, fontSize: 16, fontWeight: "600" },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: 16, gap: 4 },
  footerText: { color: c.muted, fontSize: 14 },
  link: { color: c.brandPrimary, fontSize: 14, fontWeight: "600" },
  segment: { flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: 12, padding: 4 },
  segItem: { flex: 1, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segActive: { backgroundColor: c.surface },
  segText: { fontSize: 14, color: c.muted, fontWeight: "500" },
  segTextActive: { color: c.onSurface },
  error: { color: c.error, fontSize: 14 },
  notice: { color: c.onBrandTertiary, backgroundColor: c.brandTertiary, padding: 12, borderRadius: 12, fontSize: 14, lineHeight: 20 },
}));
